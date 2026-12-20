import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { User } from '@supabase/supabase-js';
import { and, eq } from 'drizzle-orm';
import { DATABASE } from '../../integrations/database/database.client';
import type {
  Database,
  DatabaseExecutor,
} from '../../integrations/database/database.client';
import { customers, orders } from '../../integrations/database/database.schema';
import { resolvePhone } from '../../shared/contact/contact.request';
import { lockCustomers, moveOrder } from '../customers/customer.merge';
import { CustomersService } from '../customers/customers.service';
import type { OrderDto } from './dto/order.dto';
import { parseOrderReference } from './order.reference';
import { OrdersService } from './orders.service';

const MAX_FAILURES = 5;
const WINDOW_MS = 60 * 60 * 1000;

type Reference = NonNullable<ReturnType<typeof parseOrderReference>>;

/** Adds an order made as a guest on another device to the account. */
@Injectable()
export class OrderClaimService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly customers: CustomersService,
    private readonly orders: OrdersService,
  ) {}

  async claim(user: User, number: string, now = new Date()): Promise<OrderDto> {
    const reference = parseOrderReference(number);

    if (!reference) {
      throw new BadRequestException('number must look like GR-1042 or 1042');
    }

    // Thrown after the transaction: an exception inside would undo the count.
    const result = await this.db.transaction((tx) =>
      this.tryClaim(tx, user, reference, now),
    );

    if (result === 'limited') {
      throw new HttpException(
        'Too many attempts; try again in an hour',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (result === 'failed') {
      throw new NotFoundException('Order not found');
    }

    return this.orders.getForCustomer(user, result.orderId);
  }

  private async tryClaim(
    tx: DatabaseExecutor,
    user: User,
    reference: Reference,
    now: Date,
  ): Promise<'limited' | 'failed' | { orderId: string }> {
    await this.customers.ensure(user, tx);
    const account = (await lockCustomers(tx, [user.id])).get(user.id)!;
    const since = account.claimFailuresSince;
    const isRecent =
      since !== null && now.getTime() - since.getTime() < WINDOW_MS;
    const failures = isRecent ? account.claimFailures : 0;

    if (failures >= MAX_FAILURES) {
      return 'limited';
    }

    const [order] = await tx
      .select({
        id: orders.id,
        customerId: orders.customerId,
        contactPhone: orders.contactPhone,
        isGuest: customers.isGuest,
      })
      .from(orders)
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .where(
        and(
          eq(orders.number, reference.number),
          reference.store ? eq(orders.store, reference.store) : undefined,
        ),
      );

    if (order?.customerId === user.id) {
      return { orderId: order.id };
    }

    const phone = resolvePhone(null, user.phone);

    if (
      order?.isGuest &&
      phone &&
      order.contactPhone === phone &&
      (await this.lockGuestOrder(tx, order.customerId, order.id))
    ) {
      await moveOrder(tx, order.id, order.customerId, user.id);
      await this.saveFailures(tx, user.id, 0, null);
      return { orderId: order.id };
    }

    await this.saveFailures(tx, user.id, failures + 1, isRecent ? since : now);
    return 'failed';
  }

  /** `false` when the guest's data was moved to an account in the meantime. */
  private async lockGuestOrder(
    tx: DatabaseExecutor,
    guestId: string,
    orderId: string,
  ): Promise<boolean> {
    await lockCustomers(tx, [guestId]);
    const rows = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.customerId, guestId)))
      .for('update');
    return rows.length > 0;
  }

  private async saveFailures(
    tx: DatabaseExecutor,
    customerId: string,
    claimFailures: number,
    claimFailuresSince: Date | null,
  ): Promise<void> {
    await tx
      .update(customers)
      .set({ claimFailures, claimFailuresSince })
      .where(eq(customers.id, customerId));
  }
}
