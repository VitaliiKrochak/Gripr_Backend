import { and, asc, eq, inArray, or } from 'drizzle-orm';
import type { DatabaseExecutor } from '../../integrations/database/database.client';
import {
  cartItems,
  customers,
  customProposals,
  customRequests,
  messages,
  orders,
  orderStatusHistory,
  printFiles,
  printRequestItems,
  printRequests,
} from '../../integrations/database/database.schema';
import type { Customer } from '../../integrations/database/database.schema';
import { mergeCartLines } from '../cart/cart.lines';

/** Locks customers in the order of their ids, so merges cannot deadlock. */
export async function lockCustomers(
  tx: DatabaseExecutor,
  ids: string[],
): Promise<Map<string, Customer>> {
  const rows = await tx
    .select()
    .from(customers)
    .where(inArray(customers.id, ids))
    .orderBy(asc(customers.id))
    .for('update');
  return new Map(rows.map((row) => [row.id, row]));
}

/** Moves everything a guest has to an account; both rows must be locked. */
export async function moveGuest(
  tx: DatabaseExecutor,
  guest: Customer,
  account: Customer,
): Promise<void> {
  for (const table of [orders, customRequests, printRequests, printFiles]) {
    await tx
      .update(table)
      .set({ customerId: account.id })
      .where(eq(table.customerId, guest.id));
  }

  await tx
    .update(messages)
    .set({ authorId: account.id })
    .where(eq(messages.authorId, guest.id));
  await tx
    .update(orderStatusHistory)
    .set({ changedBy: account.id })
    .where(eq(orderStatusHistory.changedBy, guest.id));
  await moveCart(tx, guest.id, account.id);
  await fillEmptyFields(tx, guest, account);
  await tx
    .update(customers)
    .set({ mergedIntoId: account.id, mergedAt: new Date() })
    .where(eq(customers.id, guest.id));
}

/** Moves one guest order with its requests, their files, and conversations. */
export async function moveOrder(
  tx: DatabaseExecutor,
  orderId: string,
  guestId: string,
  accountId: string,
): Promise<void> {
  await tx
    .update(orders)
    .set({ customerId: accountId })
    .where(eq(orders.id, orderId));
  const custom = await tx
    .update(customRequests)
    .set({ customerId: accountId })
    .where(eq(customRequests.orderId, orderId))
    .returning({
      id: customRequests.id,
      labSpecification: customRequests.labSpecification,
      modelFiles: customRequests.modelFiles,
    });
  const prints = await tx
    .update(printRequests)
    .set({ customerId: accountId })
    .where(eq(printRequests.orderId, orderId))
    .returning({ id: printRequests.id });
  const customIds = custom.map((request) => request.id);
  const printIds = prints.map((request) => request.id);

  const proposals = await tx
    .select({ labSpecification: customProposals.labSpecification })
    .from(customProposals)
    .where(inArray(customProposals.requestId, customIds));
  const items = await tx
    .select({ fileId: printRequestItems.fileId })
    .from(printRequestItems)
    .where(inArray(printRequestItems.requestId, printIds));
  const fileIds = [
    ...[...custom, ...proposals].flatMap(
      (row) => row.labSpecification?.sourceFile?.id ?? [],
    ),
    ...custom.flatMap((row) => row.modelFiles.map((file) => file.id)),
    ...items.flatMap((item) => item.fileId ?? []),
  ];
  await tx
    .update(printFiles)
    .set({ customerId: accountId })
    .where(
      and(inArray(printFiles.id, fileIds), eq(printFiles.customerId, guestId)),
    );

  await tx
    .update(messages)
    .set({ authorId: accountId })
    .where(
      and(
        eq(messages.authorId, guestId),
        or(
          eq(messages.orderId, orderId),
          inArray(messages.customRequestId, customIds),
          inArray(messages.printRequestId, printIds),
        ),
      ),
    );
  await tx
    .update(orderStatusHistory)
    .set({ changedBy: accountId })
    .where(
      and(
        eq(orderStatusHistory.orderId, orderId),
        eq(orderStatusHistory.changedBy, guestId),
      ),
    );
}

async function moveCart(
  tx: DatabaseExecutor,
  guestId: string,
  accountId: string,
): Promise<void> {
  const linesOf = (customerId: string) =>
    tx
      .select()
      .from(cartItems)
      .where(eq(cartItems.customerId, customerId))
      .orderBy(asc(cartItems.createdAt));
  const { quantities, moved, removed } = mergeCartLines(
    await linesOf(accountId),
    await linesOf(guestId),
  );

  await tx
    .update(cartItems)
    .set({ customerId: accountId })
    .where(inArray(cartItems.id, moved));
  await tx.delete(cartItems).where(inArray(cartItems.id, removed));

  for (const { id, quantity } of quantities) {
    await tx.update(cartItems).set({ quantity }).where(eq(cartItems.id, id));
  }
}

/** The remembered contact and address, each only as a whole. */
async function fillEmptyFields(
  tx: DatabaseExecutor,
  guest: Customer,
  account: Customer,
): Promise<void> {
  const values: Partial<Customer> = {};

  if (!account.contactMethod && guest.contactMethod) {
    values.contactMethod = guest.contactMethod;
    values.contactValue = guest.contactValue;
  }

  if (
    !account.deliveryCityRef &&
    !account.deliveryWarehouseRef &&
    guest.deliveryCityRef
  ) {
    values.deliveryCityRef = guest.deliveryCityRef;
    values.deliveryCityName = guest.deliveryCityName;
    values.deliveryWarehouseRef = guest.deliveryWarehouseRef;
    values.deliveryWarehouseName = guest.deliveryWarehouseName;
  }

  if (Object.keys(values).length) {
    await tx.update(customers).set(values).where(eq(customers.id, account.id));
  }
}
