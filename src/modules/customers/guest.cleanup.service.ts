import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  and,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { CloudinaryService } from '../../integrations/cloudinary/cloudinary.service';
import { DATABASE } from '../../integrations/database/database.client';
import type {
  Database,
  DatabaseExecutor,
} from '../../integrations/database/database.client';
import {
  cartItems,
  customers,
  customRequests,
  messages,
  orderItems,
  orders,
  printFiles,
  printRequests,
} from '../../integrations/database/database.schema';
import { qualified } from '../../integrations/database/database.sql';
import { SupabaseAdminService } from '../../integrations/supabase/supabase.admin.service';
import { customerUploadFolder } from '../media/media.folders';

const GUEST_DAYS = 30;
const MAX_PER_RUN = 500;

/**
 * Removes guests without orders or requests 30 days after their last
 * activity, with their carts, drafts, images, and Supabase users. Supabase
 * never removes anonymous users itself.
 */
@Injectable()
export class GuestCleanupService {
  private readonly logger = new Logger(GuestCleanupService.name);
  private warnedAboutKey = false;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly cloudinary: CloudinaryService,
    private readonly supabase: SupabaseAdminService,
  ) {}

  /** Before the model file cleanup at 03:30, which removes ownerless files. */
  @Cron('15 3 * * *', { name: 'guest-cleanup', timeZone: 'Europe/Kyiv' })
  async cleanup(now = new Date()): Promise<{ guests: number; users: number }> {
    const cutoff = new Date(now.getTime() - GUEST_DAYS * 86_400_000);
    const expired = this.expiredGuest(cutoff);
    const candidates = await this.db
      .select({ id: customers.id })
      .from(customers)
      .where(expired)
      .limit(MAX_PER_RUN);
    const deleted: string[] = [];

    await this.each('guests', candidates, async ({ id }) => {
      if (await this.deleteGuest(id, expired)) deleted.push(id);
    });

    const users = await this.deleteUsers(deleted, cutoff);

    if (deleted.length || users) {
      this.logger.log(
        `Removed ${deleted.length} inactive guests and ${users} anonymous users`,
      );
    }

    return { guests: deleted.length, users };
  }

  /**
   * The images go in the same transaction: when Cloudinary fails, the guest
   * stays and is tried again the next night.
   */
  private deleteGuest(id: string, expired: SQL): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      // The conditions again: the guest may have just come back.
      const [guest] = await tx
        .delete(customers)
        .where(and(eq(customers.id, id), expired))
        .returning({ mergedAt: customers.mergedAt });

      if (guest && !guest.mergedAt) {
        const folder = customerUploadFolder(this.cloudinary, id);

        if (!(await this.usesImages(tx, folder))) {
          await this.cloudinary.deleteFolder(folder);
        }
      }

      return Boolean(guest);
    });
  }

  private expiredGuest(cutoff: Date): SQL {
    const customerId = qualified(customers.id);

    return and(
      eq(customers.isGuest, true),
      or(
        and(isNotNull(customers.mergedAt), lt(customers.mergedAt, cutoff)),
        and(isNull(customers.mergedAt), lt(customers.updatedAt, cutoff)),
      ),
      notExists(
        this.db
          .select({ id: cartItems.id })
          .from(cartItems)
          .where(
            and(
              eq(cartItems.customerId, customerId),
              gte(cartItems.updatedAt, cutoff),
            ),
          ),
      ),
      notExists(
        this.db
          .select({ id: printFiles.id })
          .from(printFiles)
          .where(
            and(
              eq(printFiles.customerId, customerId),
              gte(printFiles.updatedAt, cutoff),
            ),
          ),
      ),
      notExists(
        this.db
          .select({ id: orders.id })
          .from(orders)
          .where(eq(orders.customerId, customerId)),
      ),
      notExists(
        this.db
          .select({ id: customRequests.id })
          .from(customRequests)
          .where(eq(customRequests.customerId, customerId)),
      ),
      notExists(
        this.db
          .select({ id: printRequests.id })
          .from(printRequests)
          .where(
            and(
              eq(printRequests.customerId, customerId),
              or(
                ne(printRequests.status, 'draft'),
                gte(printRequests.updatedAt, cutoff),
              ),
            ),
          ),
      ),
    )!;
  }

  /** After a claim the request is in an account, its images still here. */
  private async usesImages(
    executor: DatabaseExecutor,
    folder: string,
  ): Promise<boolean> {
    const pattern = `%${folder}/%`;
    const requests = await executor
      .select({ id: customRequests.id })
      .from(customRequests)
      .where(sql`${customRequests.referenceImages}::text like ${pattern}`)
      .limit(1);
    const attachments = await executor
      .select({ id: messages.id })
      .from(messages)
      .where(sql`${messages.attachments}::text like ${pattern}`)
      .limit(1);
    const items = await executor
      .select({ id: orderItems.id })
      .from(orderItems)
      .where(sql`${orderItems.imageUrl} like ${pattern}`)
      .limit(1);

    return requests.length + attachments.length + items.length > 0;
  }

  /**
   * Deletes the Supabase users of removed guests, then those without any
   * data here: visitors who saved nothing, and earlier failures.
   */
  private async deleteUsers(deleted: string[], cutoff: Date): Promise<number> {
    if (!this.supabase.isConfigured()) {
      if (!this.warnedAboutKey) {
        this.logger.warn(
          'SUPABASE_SECRET_KEY is not set: anonymous Supabase users are not removed',
        );
        this.warnedAboutKey = true;
      }

      return 0;
    }

    let removed = 0;
    const remove = async (id: string) => {
      await this.supabase.deleteUser(id);
      removed += 1;
    };

    await this.each('Supabase users', deleted, remove);
    await this.each('users without data', [cutoff], async () => {
      const stale = (await this.supabase.anonymousUsers())
        .filter((user) => user.createdAt < cutoff)
        .map((user) => user.id);
      await this.each(
        'Supabase users',
        (await this.withoutCustomer(stale)).slice(0, MAX_PER_RUN),
        remove,
      );
    });

    return removed;
  }

  private async withoutCustomer(ids: string[]): Promise<string[]> {
    const known = new Set<string>();

    for (let start = 0; start < ids.length; start += MAX_PER_RUN) {
      const rows = await this.db
        .select({ id: customers.id })
        .from(customers)
        .where(inArray(customers.id, ids.slice(start, start + MAX_PER_RUN)));
      rows.forEach((row) => known.add(row.id));
    }

    return ids.filter((id) => !known.has(id));
  }

  /** One failure must not stop the rest; ids are never logged. */
  private async each<T>(
    what: string,
    items: T[],
    action: (item: T) => Promise<void>,
  ): Promise<void> {
    let failed = 0;
    let reason = '';

    for (const item of items) {
      try {
        await action(item);
      } catch (error) {
        failed += 1;
        reason ||= reasonOf(error);
      }
    }

    if (failed) {
      this.logger.error(`Could not remove ${what} (${failed}): ${reason}`);
    }
  }
}

/** Query errors list the parameters, so their cause is logged instead. */
function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  return error.cause instanceof Error ? error.cause.message : error.message;
}
