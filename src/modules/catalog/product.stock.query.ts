import { sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import {
  gemstones,
  metals,
  optionGroups,
  optionValues,
  products,
  productStock,
} from '../../integrations/database/database.schema';
import { qualified } from '../../integrations/database/database.sql';

const list = (values: SQL[]): SQL => sql.join(values, sql`, `);

/**
 * The outer product has a ready choice: a row with pieces whose values all
 * exist and are available. Every `choices` condition must hold for that same
 * row. The twin for a loaded product is `readySelections`.
 */
export function hasReadyStock(...choices: SQL[]): SQL<boolean> {
  return sql<boolean>`exists (
    select 1 from ${productStock} s
    where s.product_id = ${qualified(products.id)}
      and s.quantity > 0
      and not exists (
        select 1 from unnest(s.option_value_ids) as chosen(id)
        left join ${optionValues} v on v.id = chosen.id
        where v.id is null or not v.is_available
      )
      ${sql.join(choices.map((choice) => sql` and ${choice}`))}
  )`;
}

/** Conditions on the values of the stock row, for `hasReadyStock`. */
export const readyChoice = {
  ringSizes: (sizes: number[]): SQL => sql`exists (
    select 1 from ${optionValues} v
    join ${optionGroups} g on g.id = v.group_id
    where v.id = any(s.option_value_ids) and g.kind = 'size'
      and v.size_value in (${list(sizes.map((size) => sql`${size}::real`))})
  )`,
  metals: (codes: string[]): SQL => sql`exists (
    select 1 from ${optionValues} v
    join ${metals} m on m.id = v.metal_id
    where v.id = any(s.option_value_ids)
      and m.code in (${list(codes.map((code) => sql`${code}`))})
  )`,
  gemstones: (codes: string[]): SQL => sql`exists (
    select 1 from ${optionValues} v
    join ${gemstones} m on m.id = v.gemstone_id
    where v.id = any(s.option_value_ids)
      and m.code in (${list(codes.map((code) => sql`${code}`))})
  )`,
};

/** Ready pieces of the outer product over all choices. */
export const totalStock = sql<number>`(select coalesce(sum(${qualified(productStock.quantity)}), 0)::int from ${productStock} where ${qualified(productStock.productId)} = ${qualified(products.id)})`;
