import {
  AnyPgColumn,
  boolean,
  index,
  integer,
  real,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { appSchema, contactColumns, timestamps } from './common.schema';

/** `id` is the Supabase Auth user id. */
export const customers = appSchema.table(
  'customers',
  {
    id: uuid('id').primaryKey(),
    phone: text('phone'),
    firstName: text('first_name'),
    lastName: text('last_name'),
    email: text('email'),
    ringSize: real('ring_size'),
    deliveryCityRef: text('delivery_city_ref'),
    deliveryCityName: text('delivery_city_name'),
    deliveryWarehouseRef: text('delivery_warehouse_ref'),
    deliveryWarehouseName: text('delivery_warehouse_name'),
    /** The contact of the last order or request, filled in next time. */
    ...contactColumns,
    /** An anonymous Supabase user; the phone in their orders is not verified. */
    isGuest: boolean('is_guest').notNull().default(false),
    /** The account a guest's data was moved to after signing in. */
    mergedIntoId: uuid('merged_into_id').references(
      (): AnyPgColumn => customers.id,
      { onDelete: 'set null' },
    ),
    mergedAt: timestamp('merged_at', { withTimezone: true }),
    /** Failed attempts to claim a guest order within an hour. */
    claimFailures: integer('claim_failures').notNull().default(0),
    claimFailuresSince: timestamp('claim_failures_since', {
      withTimezone: true,
    }),
    ...timestamps,
  },
  (table) => [index('customers_merged_into_idx').on(table.mergedIntoId)],
);

export type Customer = typeof customers.$inferSelect;
