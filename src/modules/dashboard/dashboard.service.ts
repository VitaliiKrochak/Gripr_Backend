import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, lte, sql } from 'drizzle-orm';
import { DATABASE } from '../../integrations/database/database.client';
import type { Database } from '../../integrations/database/database.client';
import {
  customers,
  customRequests,
  optionGroups,
  optionValues,
  ORDER_STATUSES,
  orders,
  payments,
  products,
  productStock,
} from '../../integrations/database/database.schema';
import type {
  OrderStatus,
  Store,
} from '../../integrations/database/database.schema';
import { qualified } from '../../integrations/database/database.sql';
import { totalStock } from '../catalog/product.stock.query';
import type { DashboardSummaryDto } from './dashboard.dto';

const LOW_STOCK_ROWS = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class DashboardService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Figures of one store; the customer count covers the shared accounts. */
  async summary(store: Store, now = new Date()): Promise<DashboardSummaryDto> {
    const since = new Date(now.getTime() - 30 * DAY_MS);
    const [
      statusCounts,
      [revenue],
      [{ newCustomRequests }],
      [{ publishedProducts }],
      [{ lowStockProducts }],
      lowStock,
      [{ customerCount }],
    ] = await Promise.all([
      this.db
        .select({ status: orders.status, total: count() })
        .from(orders)
        .where(eq(orders.store, store))
        .groupBy(orders.status),
      this.db
        .select({
          total: sql<number>`coalesce(sum(${payments.amount}), 0)::int`,
          last30Days: sql<number>`coalesce(sum(${payments.amount}) filter (where ${payments.paidAt} >= ${since.toISOString()}), 0)::int`,
          metal: sql<number>`coalesce(sum(${payments.amount}) filter (where ${payments.type} = 'metal'), 0)::int`,
          metalLast30Days: sql<number>`coalesce(sum(${payments.amount}) filter (where ${payments.type} = 'metal' and ${payments.paidAt} >= ${since.toISOString()}), 0)::int`,
        })
        .from(payments)
        .innerJoin(orders, eq(orders.id, payments.orderId))
        .where(and(eq(payments.status, 'success'), eq(orders.store, store))),
      this.db
        .select({ newCustomRequests: count() })
        .from(customRequests)
        .where(
          and(
            eq(customRequests.status, 'new'),
            eq(customRequests.store, store),
          ),
        ),
      this.db
        .select({ publishedProducts: count() })
        .from(products)
        .where(
          and(eq(products.status, 'published'), eq(products.store, store)),
        ),
      this.db
        .select({ lowStockProducts: count() })
        .from(products)
        .where(
          and(
            eq(products.store, store),
            eq(products.status, 'published'),
            eq(products.availability, 'in_stock'),
            lte(totalStock, 1),
          ),
        ),
      this.db
        .select({
          productId: products.id,
          productName: products.name,
          options: sql<
            string[]
          >`coalesce((select json_agg(${qualified(optionValues.label)} order by ${qualified(optionGroups.sortOrder)}) from ${optionValues} inner join ${optionGroups} on ${qualified(optionGroups.id)} = ${qualified(optionValues.groupId)} where ${qualified(optionValues.id)} = any(${qualified(productStock.optionValueIds)})), '[]'::json)`,
          quantity: productStock.quantity,
        })
        .from(productStock)
        .innerJoin(products, eq(products.id, productStock.productId))
        .where(
          and(
            eq(products.store, store),
            eq(products.status, 'published'),
            lte(productStock.quantity, 1),
          ),
        )
        .orderBy(asc(productStock.quantity), asc(products.name))
        .limit(LOW_STOCK_ROWS),
      this.db
        .select({ customerCount: count() })
        .from(customers)
        .where(eq(customers.isGuest, false)),
    ]);

    const ordersByStatus = Object.fromEntries(
      ORDER_STATUSES.map((status) => [status, 0]),
    ) as Record<OrderStatus, number>;

    for (const row of statusCounts) {
      ordersByStatus[row.status] = row.total;
    }

    return {
      ordersByStatus,
      revenue,
      newCustomRequests,
      publishedProducts,
      lowStockProducts,
      lowStock,
      customers: customerCount,
    };
  }
}
