import { BadRequestException, ConflictException } from '@nestjs/common';
import { eq, inArray, sql } from 'drizzle-orm';
import type { DatabaseExecutor } from '../../integrations/database/database.client';
import {
  optionGroups,
  optionValues,
  productStock,
} from '../../integrations/database/database.schema';
import type { ProductStockInputDto } from './dto/product.dto';
import { normalizeValueIds, stockSelectionError } from './product.stock';

/**
 * Replaces the ready pieces of a product. Rows are matched by their choice,
 * so a kept choice keeps its id, which order items point to.
 */
export async function saveStock(
  tx: DatabaseExecutor,
  productId: string,
  input: ProductStockInputDto[],
): Promise<void> {
  const groups = await loadGroups(tx, productId);
  const rows = new Map<string, { ids: string[]; quantity: number }>();

  for (const row of input) {
    const ids = normalizeValueIds(row.optionValueIds);
    const error = stockSelectionError(groups, ids);

    if (error) {
      throw new BadRequestException(error);
    }

    if (rows.has(ids.join())) {
      throw new BadRequestException(
        'List every choice of ready pieces only once',
      );
    }

    rows.set(ids.join(), { ids, quantity: row.quantity });
  }

  const current = await lockRows(tx, productId);
  const stale = current.filter((row) => !rows.has(row.optionValueIds.join()));

  if (stale.length) {
    await deleteRows(tx, stale);
  }

  for (const { ids, quantity } of rows.values()) {
    await tx
      .insert(productStock)
      .values({ productId, optionValueIds: ids, quantity })
      .onConflictDoUpdate({
        target: [productStock.productId, productStock.optionValueIds],
        set: { quantity },
      });
  }
}

/**
 * Call after every change of a product's options. Empty rows that no longer
 * fit are removed; pieces that exist must be moved by staff first.
 */
export async function assertStockMatchesOptions(
  tx: DatabaseExecutor,
  productId: string,
): Promise<void> {
  const rows = await lockRows(tx, productId);

  if (!rows.length) {
    return;
  }

  const groups = await loadGroups(tx, productId);
  const broken = rows.filter((row) =>
    stockSelectionError(groups, row.optionValueIds),
  );

  if (broken.some((row) => row.quantity > 0)) {
    throw new ConflictException(
      'Ready pieces no longer match the options; update the stock first',
    );
  }

  if (broken.length) {
    await deleteRows(tx, broken);
  }
}

/**
 * Returns pieces to a choice whose row is unknown or was deleted. `false`
 * when the product no longer offers this choice.
 */
export async function returnToStock(
  tx: DatabaseExecutor,
  productId: string,
  optionValueIds: string[],
  quantity: number,
): Promise<boolean> {
  if (stockSelectionError(await loadGroups(tx, productId), optionValueIds)) {
    return false;
  }

  await tx
    .insert(productStock)
    .values({ productId, optionValueIds, quantity })
    .onConflictDoUpdate({
      target: [productStock.productId, productStock.optionValueIds],
      set: { quantity: sql`${productStock.quantity} + ${quantity}` },
    });
  return true;
}

/** Locked in the order of their ids, like the rows of an order. */
function lockRows(tx: DatabaseExecutor, productId: string) {
  return tx
    .select()
    .from(productStock)
    .where(eq(productStock.productId, productId))
    .orderBy(productStock.id)
    .for('update');
}

async function deleteRows(
  tx: DatabaseExecutor,
  rows: Array<{ id: string }>,
): Promise<void> {
  await tx.delete(productStock).where(
    inArray(
      productStock.id,
      rows.map((row) => row.id),
    ),
  );
}

async function loadGroups(tx: DatabaseExecutor, productId: string) {
  const groups = await tx
    .select({
      id: optionGroups.id,
      name: optionGroups.name,
      kind: optionGroups.kind,
      isRequired: optionGroups.isRequired,
    })
    .from(optionGroups)
    .where(eq(optionGroups.productId, productId));
  const values = await tx
    .select({ id: optionValues.id, groupId: optionValues.groupId })
    .from(optionValues)
    .innerJoin(optionGroups, eq(optionGroups.id, optionValues.groupId))
    .where(eq(optionGroups.productId, productId));

  return groups.map((group) => ({
    ...group,
    values: values.filter((value) => value.groupId === group.id),
  }));
}
