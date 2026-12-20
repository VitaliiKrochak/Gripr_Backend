import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { User } from '@supabase/supabase-js';
import {
  and,
  count,
  desc,
  eq,
  getTableColumns,
  ilike,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import { DATABASE } from '../../integrations/database/database.client';
import type {
  Database,
  DatabaseExecutor,
} from '../../integrations/database/database.client';
import { customers, orders } from '../../integrations/database/database.schema';
import { qualified } from '../../integrations/database/database.sql';
import { SupabaseService } from '../../integrations/supabase/supabase.service';
import type { Contact } from '../../shared/contact/contact';
import { resolveContact } from '../../shared/contact/contact.request';
import { toOffset, toPage } from '../../shared/pagination/pagination';
import { normalizeUkrainianPhone } from '../../shared/phone/ukrainian.phone';
import type {
  CustomerDetailsDto,
  CustomerListQueryDto,
  CustomerPageDto,
} from './customer.admin.dto';
import { orderReference } from '../orders/order.reference';
import type { CustomerDto, UpdateCustomerDto } from './customer.dto';
import { lockCustomers, moveGuest } from './customer.merge';

const {
  mergedIntoId,
  mergedAt: _mergedAt,
  claimFailures: _claimFailures,
  claimFailuresSince: _claimFailuresSince,
  ...publicColumns
} = getTableColumns(customers);

@Injectable()
export class CustomersService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly supabase: SupabaseService,
  ) {}

  /**
   * Returns the customer profile for a Supabase user, creating it on first
   * use. Must be called before writing rows that reference the customer, in
   * the same transaction, so that a merge cannot leave them behind.
   */
  async ensure(
    user: User,
    executor: DatabaseExecutor = this.db,
  ): Promise<CustomerDto> {
    const phone = user.phone ? normalizeUkrainianPhone(user.phone) : null;
    const [{ mergedInto, ...customer }] = await executor
      .insert(customers)
      .values({ id: user.id, phone, isGuest: user.is_anonymous === true })
      .onConflictDoUpdate({
        target: customers.id,
        set: {
          phone: sql`coalesce(excluded.phone, ${customers.phone})`,
          // A guest who adds a phone becomes a customer, never the other way.
          isGuest: sql`${customers.isGuest} and excluded.is_guest`,
        },
      })
      .returning({ ...publicColumns, mergedInto: mergedIntoId });

    if (mergedInto) {
      throw new ConflictException(
        'This guest session was moved to an account; sign in again',
      );
    }

    return customer;
  }

  /** Moves everything of a guest session to the signed-in customer. */
  async mergeGuest(user: User, guestAccessToken: string): Promise<CustomerDto> {
    const guest = await this.supabase
      .getUser(guestAccessToken)
      .catch(() => null);

    if (!guest?.is_anonymous || guest.id === user.id) {
      throw invalidGuest();
    }

    await this.db.transaction(async (tx) => {
      await this.ensure(user, tx);
      const locked = await lockCustomers(tx, [user.id, guest.id]);
      const row = locked.get(guest.id);

      // A guest without a row saved nothing.
      if (!row || row.mergedIntoId === user.id) return;

      if (row.mergedIntoId) {
        throw new ConflictException(
          'This guest session was moved to another account',
        );
      }

      // An old token of a guest who has become a customer with a phone.
      if (!row.isGuest) {
        throw invalidGuest();
      }

      await moveGuest(tx, row, locked.get(user.id)!);
    });

    return this.ensure(user);
  }

  async update(user: User, dto: UpdateCustomerDto): Promise<CustomerDto> {
    const { contactMethod, contactValue, ...values } = dto;
    const { phone } = await this.ensure(user);
    const contact =
      contactMethod === undefined && contactValue === undefined
        ? {}
        : resolveContact({ contactMethod, contactValue }, phone);
    const [customer] = await this.db
      .update(customers)
      .set({ ...values, ...contact })
      .where(eq(customers.id, user.id))
      .returning(publicColumns);

    return customer;
  }

  /** Keeps the contact a customer chose, to fill it in next time. */
  async rememberContact(
    executor: DatabaseExecutor,
    customerId: string,
    { contactMethod, contactValue }: Contact,
  ): Promise<void> {
    if (contactMethod) {
      await executor
        .update(customers)
        .set({ contactMethod, contactValue })
        .where(eq(customers.id, customerId));
    }
  }

  async list(query: CustomerListQueryDto): Promise<CustomerPageDto> {
    const pattern = query.q ? `%${query.q.trim()}%` : undefined;
    // The data of a moved guest is in the account.
    const where = and(
      isNull(mergedIntoId),
      pattern
        ? or(
            ilike(customers.phone, pattern),
            ilike(customers.firstName, pattern),
            ilike(customers.lastName, pattern),
            ilike(customers.email, pattern),
          )
        : undefined,
    );

    const [items, [{ total }]] = await Promise.all([
      this.db
        .select({ ...publicColumns, ...this.statsColumns() })
        .from(customers)
        .where(where)
        .orderBy(desc(customers.createdAt))
        .limit(query.pageSize)
        .offset(toOffset(query)),
      this.db.select({ total: count() }).from(customers).where(where),
    ]);

    return toPage(items, total, query);
  }

  async get(id: string): Promise<CustomerDetailsDto> {
    const [customer] = await this.db
      .select({ ...publicColumns, ...this.statsColumns() })
      .from(customers)
      .where(eq(customers.id, id));

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const customerOrders = await this.db
      .select({
        id: orders.id,
        store: orders.store,
        number: orders.number,
        status: orders.status,
        total: orders.total,
        paidAmount: orders.paidAmount,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(eq(orders.customerId, id))
      .orderBy(desc(orders.createdAt));

    return {
      ...customer,
      orders: customerOrders.map((order) => ({
        ...order,
        reference: orderReference(order.store, order.number),
      })),
    };
  }

  private statsColumns() {
    return {
      orderCount: sql<number>`(select count(*)::int from ${orders} where ${qualified(orders.customerId)} = ${qualified(customers.id)})`,
      totalPaid: sql<number>`(select coalesce(sum(${qualified(orders.paidAmount)}), 0)::int from ${orders} where ${qualified(orders.customerId)} = ${qualified(customers.id)})`,
    };
  }
}

/** One answer for every reason, and never with the token. */
function invalidGuest(): BadRequestException {
  return new BadRequestException('The guest session is not valid');
}
