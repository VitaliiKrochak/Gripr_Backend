import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const FOLDER = join(__dirname, '../drizzle');

/** E2e databases start empty, so the data copy is checked here. */
describe('Stock migration (e2e)', () => {
  const client = new PGlite();
  const { entries } = JSON.parse(
    readFileSync(join(FOLDER, 'meta/_journal.json'), 'utf8'),
  ) as { entries: Array<{ idx: number; tag: string }> };

  async function migrate(from: number, to: number) {
    for (const { idx, tag } of entries) {
      if (idx >= from && idx <= to) {
        await client.exec(readFileSync(join(FOLDER, `${tag}.sql`), 'utf8'));
      }
    }
  }

  const id = (n: number) =>
    `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;

  afterAll(async () => {
    await client.close();
  });

  it('moves the old quantity to the default choice', async () => {
    await migrate(0, 14);
    await client.exec(`
      insert into app.products (id, slug, name, type, base_price, availability, stock_quantity) values
        ('${id(1)}', 'ring', 'r', 'ring', 1, 'in_stock', 3),
        ('${id(2)}', 'plain', 'p', 'earrings', 1, 'in_stock', 2),
        ('${id(3)}', 'empty', 'e', 'ring', 1, 'in_stock', 0),
        ('${id(4)}', 'made', 'm', 'ring', 1, 'made_to_order', 5);
      insert into app.option_groups (id, product_id, kind, name, is_required) values
        ('${id(11)}', '${id(1)}', 'metal', 'm', true),
        ('${id(12)}', '${id(1)}', 'size', 's', true),
        ('${id(13)}', '${id(1)}', 'engraving', 'e', true),
        ('${id(14)}', '${id(1)}', 'coating', 'c', false);
      insert into app.option_values (id, group_id, label, is_default, is_available, sort_order) values
        ('${id(99)}', '${id(11)}', 'default', true, true, 1),
        ('${id(21)}', '${id(11)}', 'other', false, true, 0),
        ('${id(22)}', '${id(12)}', 'unavailable default', true, false, 0),
        ('${id(23)}', '${id(12)}', 'first available', false, true, 1),
        ('${id(24)}', '${id(13)}', 'engraving', true, true, 0),
        ('${id(25)}', '${id(14)}', 'optional', true, true, 0);
    `);

    await migrate(15, 16);

    const { rows } = await client.query(
      'select product_id, option_value_ids, quantity from app.product_stock order by product_id',
    );
    expect(rows).toEqual([
      {
        product_id: id(1),
        option_value_ids: [id(23), id(99)],
        quantity: 3,
      },
      { product_id: id(2), option_value_ids: [], quantity: 2 },
    ]);
    await expect(
      client.query('select stock_quantity from app.products'),
    ).rejects.toThrow();
  });
});
