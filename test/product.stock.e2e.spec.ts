import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import {
  orderItems,
  productStock,
} from '../src/integrations/database/database.schema';
import { CartService } from '../src/modules/cart/cart.service';
import {
  cookieFor,
  createTestApp,
  TestContext,
  TestUser,
} from './support/test.app';

const DELIVERY = {
  cityRef: 'city',
  cityName: 'Київ',
  warehouseRef: 'warehouse',
  warehouseName: 'Відділення №1',
};

interface StockRow {
  id: string;
  optionValueIds: string[];
  quantity: number;
}

describe('Stock of ready pieces (e2e)', () => {
  let context: TestContext;
  const admin = cookieFor('admin');
  const server = () => context.app.getHttpServer();
  const metals = new Map<string, string>();
  const ids = {
    silver: randomUUID(),
    platinum: randomUUID(),
    s16: randomUUID(),
    s17: randomUUID(),
    s18: randomUUID(),
    engraving: randomUUID(),
  };
  const groupIds = { metal: randomUUID(), size: randomUUID() };
  let ringId: string;

  const optionGroups = (): Array<{
    id?: string;
    kind: string;
    isRequired: boolean;
    values: object[];
  }> => [
    {
      id: groupIds.metal,
      kind: 'metal',
      isRequired: true,
      values: [
        {
          id: ids.silver,
          metalId: metals.get('silver-925'),
          isDefault: true,
        },
        { id: ids.platinum, metalId: metals.get('platinum-950') },
      ],
    },
    {
      id: groupIds.size,
      kind: 'size',
      isRequired: true,
      values: [
        { id: ids.s16, sizeValue: 16, isDefault: true },
        { id: ids.s17, sizeValue: 17 },
        { id: ids.s18, sizeValue: 18 },
      ],
    },
    {
      kind: 'engraving',
      isRequired: false,
      values: [
        { id: ids.engraving, label: 'Гравіювання', productionDaysDelta: 2 },
      ],
    },
  ];
  const ready = (...pieces: Array<[string[], number]>) =>
    pieces.map(([optionValueIds, quantity]) => ({ optionValueIds, quantity }));
  const normal = () =>
    ready([[ids.silver, ids.s16], 2], [[ids.platinum, ids.s17], 1]);

  const patchRing = (body: object) =>
    request(server())
      .patch(`/api/products/${ringId}`)
      .set('Cookie', admin)
      .send(body);

  async function stock(): Promise<StockRow[]> {
    const response = await request(server())
      .get(`/api/products/${ringId}`)
      .set('Cookie', admin)
      .expect(200);
    return response.body.stock as StockRow[];
  }

  async function quantityOf(...choice: string[]): Promise<number | undefined> {
    const key = [...choice].sort().join();
    return (await stock()).find((row) => row.optionValueIds.join() === key)
      ?.quantity;
  }

  async function slugs(query: string): Promise<string[]> {
    const response = await request(server())
      .get(`/api/storefront/products?${query}`)
      .expect(200);
    return (response.body.items as Array<{ slug: string }>)
      .map((item) => item.slug)
      .sort();
  }

  const addToCart = (
    user: TestUser,
    optionValueIds: string[],
    extra: object = {},
  ) =>
    request(server())
      .post('/api/customers/me/cart/items')
      .set('Cookie', cookieFor(user))
      .send({ productId: ringId, optionValueIds, ...extra })
      .expect((response) => expect(response.status).toBeLessThan(300));
  const clearCart = (user: TestUser) =>
    request(server())
      .delete('/api/customers/me/cart')
      .set('Cookie', cookieFor(user));
  const checkout = (user: TestUser) =>
    request(server())
      .post('/api/customers/me/orders')
      .set('Cookie', cookieFor(user))
      .send({ contactName: 'Олена', delivery: DELIVERY });
  const cancel = (user: TestUser, id: string) =>
    request(server())
      .post(`/api/customers/me/orders/${id}/cancel`)
      .set('Cookie', cookieFor(user));

  beforeAll(async () => {
    context = await createTestApp();
    const response = await request(server())
      .get('/api/metals')
      .set('Cookie', admin);
    for (const row of response.body as Array<{ id: string; code: string }>) {
      metals.set(row.code, row.id);
    }

    const ring = await request(server())
      .post('/api/products')
      .set('Cookie', admin)
      .send({
        slug: 'ring',
        name: 'Каблучка',
        type: 'ring',
        status: 'published',
        basePrice: 100_000,
        productionDaysMin: 10,
        productionDaysMax: 14,
        optionGroups: optionGroups(),
        stock: normal(),
      })
      .expect(201);
    ringId = ring.body.id as string;
  });

  beforeEach(async () => {
    await clearCart('customer');
    await clearCart('otherCustomer');
    await patchRing({
      availability: 'made_to_order',
      optionGroups: optionGroups(),
      stock: normal(),
    }).expect(200);
  });

  afterAll(async () => {
    await context.close();
  });

  describe('editing', () => {
    it('saves choices with ids created in the same request', async () => {
      const rows = await stock();
      expect(rows.map((row) => row.quantity).sort()).toEqual([1, 2]);
      for (const row of rows) {
        expect(row.optionValueIds).toEqual([...row.optionValueIds].sort());
      }

      const list = await request(server())
        .get('/api/products')
        .set('Cookie', admin)
        .expect(200);
      expect(list.body.items[0].stockQuantity).toBe(3);
    });

    it('keeps the list when omitted and row ids when the choice stays', async () => {
      const before = await stock();
      await patchRing({ name: 'Каблучка' }).expect(200);
      expect(await stock()).toEqual(before);

      await patchRing({
        stock: ready([[ids.s16.toUpperCase(), ids.silver], 5]),
      }).expect(200);
      const kept = before.find((row) => row.quantity === 2)!;
      expect(await stock()).toEqual([{ ...kept, quantity: 5 }]);
    });

    it('rejects choices that are not complete and valid', async () => {
      const wrong = [
        ready([[ids.silver], 1]),
        ready([[ids.silver, ids.s16, ids.s17], 1]),
        ready([[ids.silver, ids.s16, ids.engraving], 1]),
        ready([[ids.silver, ids.s16, randomUUID()], 1]),
        ready([[ids.silver, ids.s16], 1], [[ids.s16, ids.silver], 2]),
        ready([[ids.silver, ids.s16], -1]),
      ];

      for (const value of wrong) {
        await patchRing({ stock: value }).expect(400);
      }
      expect(await quantityOf(ids.silver, ids.s16)).toBe(2);
    });

    it('protects options that ready pieces use', async () => {
      const without16 = optionGroups();
      without16[1].values = without16[1].values.slice(1);
      await patchRing({ optionGroups: without16 }).expect(409);
      await request(server())
        .delete(
          `/api/products/${ringId}/option-groups/${groupIds.size}/values/${ids.s16}`,
        )
        .set('Cookie', admin)
        .expect(409);
      await request(server())
        .delete(`/api/products/${ringId}/option-groups/${groupIds.size}`)
        .set('Cookie', admin)
        .expect(409);
      await request(server())
        .post(`/api/products/${ringId}/option-groups`)
        .set('Cookie', admin)
        .send({ kind: 'coating' })
        .expect(409);
      await request(server())
        .patch(`/api/products/${ringId}/option-groups/${groupIds.size}`)
        .set('Cookie', admin)
        .send({ kind: 'engraving' })
        .expect(409);

      await patchRing({
        stock: ready([[ids.silver, ids.s16], 0], [[ids.platinum, ids.s17], 1]),
      }).expect(200);
      await patchRing({ optionGroups: without16 }).expect(200);
      expect(await stock()).toHaveLength(1);
    });
  });

  describe('storefront', () => {
    const product = async (): Promise<Record<string, unknown>> => {
      const response = await request(server())
        .get('/api/storefront/products/ring')
        .expect(200);
      return response.body as Record<string, unknown>;
    };
    const quote = async (
      optionValueIds: string[],
      engravingText?: string,
    ): Promise<unknown> => {
      const response = await request(server())
        .post('/api/storefront/products/ring/quote')
        .send({ optionValueIds, engravingText })
        .expect(200);
      return response.body as unknown;
    };

    it('shows which choices are ready', async () => {
      const body = await product();
      expect(body.inStock).toBe(true);
      expect(body.readySelections).toHaveLength(2);
      expect(body.readySelections).toContainEqual([ids.silver, ids.s16].sort());
      expect(body).not.toHaveProperty('stock');
      expect(body).not.toHaveProperty('stockQuantity');
      expect(body.defaultQuote).toMatchObject({
        fromStock: true,
        canOrder: true,
        productionDaysMax: 0,
      });

      expect(await quote([ids.silver, ids.s17])).toMatchObject({
        fromStock: false,
        canOrder: true,
        productionDaysMin: 10,
      });
      expect(
        await quote([ids.silver, ids.s16, ids.engraving], 'Назавжди'),
      ).toMatchObject({ fromStock: true, productionDaysMax: 2 });

      const preview = await request(server())
        .get(`/api/products/${ringId}/preview`)
        .set('Cookie', admin)
        .expect(200);
      expect(preview.body.readySelections).toHaveLength(2);
    });

    it('cannot order a missing choice of a product sold only ready', async () => {
      await patchRing({ availability: 'in_stock' }).expect(200);
      expect(await quote([ids.silver, ids.s17])).toMatchObject({
        fromStock: false,
        canOrder: false,
      });
    });

    it('finds only rings ready in the chosen size and metal', async () => {
      expect(await slugs('inStock=true')).toEqual(['ring']);
      expect(await slugs('inStock=true&ringSizes=16')).toEqual(['ring']);
      expect(await slugs('inStock=true&ringSizes=18')).toEqual([]);
      expect(await slugs('ringSizes=18')).toEqual(['ring']);
      expect(
        await slugs('inStock=true&ringSizes=17&metals=platinum-950'),
      ).toEqual(['ring']);
      expect(
        await slugs('inStock=true&ringSizes=16&metals=platinum-950'),
      ).toEqual([]);
    });

    it('matches option stones and fixed stones of ready pieces', async () => {
      const gems = (
        await request(server())
          .get('/api/gemstones')
          .set('Cookie', admin)
          .expect(200)
      ).body as Array<{ id: string; code: string }>;
      const gem = (code: string) => gems.find((g) => g.code === code)!.id;
      const topaz = randomUUID();
      await request(server())
        .post('/api/products')
        .set('Cookie', admin)
        .send({
          slug: 'pendant',
          name: 'Підвіска',
          type: 'pendant',
          status: 'published',
          basePrice: 100,
          stones: [{ gemstoneId: gem('ruby'), quantity: 1, unitPrice: 0 }],
          optionGroups: [
            {
              kind: 'stone',
              isRequired: true,
              values: [
                { id: topaz, gemstoneId: gem('topaz'), isDefault: true },
                { gemstoneId: gem('pearl') },
              ],
            },
          ],
          stock: ready([[topaz], 1]),
        })
        .expect(201);

      expect(await slugs('inStock=true&gemstones=topaz')).toEqual(['pendant']);
      expect(await slugs('inStock=true&gemstones=ruby')).toEqual(['pendant']);
      expect(await slugs('inStock=true&gemstones=pearl')).toEqual([]);
      expect(await slugs('gemstones=pearl')).toEqual(['pendant']);
    });

    it('hides a ready piece while one of its values is unavailable', async () => {
      const groups = optionGroups();
      Object.assign(groups[1].values[0], { isAvailable: false });
      await patchRing({ optionGroups: groups }).expect(200);

      expect((await product()).readySelections).toEqual([
        [ids.platinum, ids.s17].sort(),
      ]);
      expect(await slugs('inStock=true&metals=silver-925')).toEqual([]);
    });

    it('lists low stock by choice on the dashboard', async () => {
      await patchRing({
        stock: ready(
          [[ids.silver, ids.s16], 2],
          [[ids.platinum, ids.s17], 1],
          [[ids.silver, ids.s18], 0],
        ),
      }).expect(200);

      const summary = await request(server())
        .get('/api/dashboard/summary')
        .set('Cookie', admin)
        .expect(200);
      const rows = (
        summary.body.lowStock as Array<{ productId: string }>
      ).filter((row) => row.productId === ringId);
      expect(rows).toEqual([
        {
          productId: ringId,
          productName: 'Каблучка',
          options: ['Срібло 925', '18'],
          quantity: 0,
        },
        {
          productId: ringId,
          productName: 'Каблучка',
          options: ['Платина 950', '17'],
          quantity: 1,
        },
      ]);
      expect(summary.body.lowStockProducts).toBe(0);
    });
  });

  describe('orders', () => {
    it('takes the exact piece and returns it on cancelling', async () => {
      await addToCart('customer', [ids.platinum, ids.s17]);
      await addToCart('customer', [ids.silver, ids.s16, ids.engraving], {
        engravingText: 'Назавжди',
      });
      const order = await checkout('customer').expect(201);

      expect(await quantityOf(ids.platinum, ids.s17)).toBe(0);
      expect(await quantityOf(ids.silver, ids.s16)).toBe(1);
      expect(order.body.productionDaysMax).toBe(2);
      for (const item of order.body.items as object[]) {
        expect(item).toMatchObject({ fromStock: true });
        expect(item).not.toHaveProperty('productStockId');
      }
      const adminOrder = await request(server())
        .get(`/api/orders/${order.body.id}`)
        .set('Cookie', admin)
        .expect(200);
      expect(adminOrder.body.items[0].productStockId).toEqual(
        expect.any(String),
      );

      await cancel('customer', order.body.id as string).expect(200);
      expect(await quantityOf(ids.platinum, ids.s17)).toBe(1);
      expect(await quantityOf(ids.silver, ids.s16)).toBe(2);
    });

    it('sells the last piece once and makes the next one to order', async () => {
      await addToCart('customer', [ids.platinum, ids.s17]);
      await addToCart('otherCustomer', [ids.platinum, ids.s17]);
      await checkout('customer').expect(201);

      const cart = await request(server())
        .get('/api/customers/me/cart')
        .set('Cookie', cookieFor('otherCustomer'))
        .expect(200);
      expect(cart.body.items[0]).toMatchObject({
        fromStock: false,
        unavailableReason: null,
        productionDaysMin: 10,
      });
    });

    it('lets one of two customers buy the last piece sold only ready', async () => {
      await patchRing({ availability: 'in_stock' }).expect(200);
      await addToCart('customer', [ids.platinum, ids.s17]);
      await addToCart('otherCustomer', [ids.platinum, ids.s17]);

      const results = await Promise.all([
        checkout('customer'),
        checkout('otherCustomer'),
      ]);
      expect(results.map((response) => response.status).sort()).toEqual([
        201, 409,
      ]);
      expect(await quantityOf(ids.platinum, ids.s17)).toBe(0);

      const loser = results[0].status === 409 ? 'customer' : 'otherCustomer';
      const cart = await request(server())
        .get('/api/customers/me/cart')
        .set('Cookie', cookieFor(loser))
        .expect(200);
      expect(cart.body.items[0].unavailableReason).toBe(
        'This choice is out of stock',
      );
    });

    it('refuses the order when the piece is sold after pricing the cart', async () => {
      const cart = context.app.get(CartService);
      const price: CartService['price'] = cart.price.bind(cart);
      await addToCart('customer', [ids.platinum, ids.s17]);
      jest
        .spyOn(cart, 'price')
        .mockImplementationOnce(async (customerId, store, executor, opts) => {
          const priced = await price(customerId, store, executor, opts);
          await executor!
            .update(productStock)
            .set({ quantity: 0 })
            .where(eq(productStock.id, priced.lines[0].stockId!));
          return priced;
        });

      const response = await checkout('customer').expect(409);
      expect(response.body.message).toBe('Stock has changed; review the cart');
      expect(await quantityOf(ids.platinum, ids.s17)).toBe(1);
      jest.restoreAllMocks();
    });

    it('returns pieces of old orders and deleted rows by their options', async () => {
      await addToCart('customer', [ids.platinum, ids.s17]);
      const order = await checkout('customer').expect(201);
      await context.db
        .update(orderItems)
        .set({ productStockId: null })
        .where(eq(orderItems.orderId, order.body.id as string));
      await cancel('customer', order.body.id as string).expect(200);
      expect(await quantityOf(ids.platinum, ids.s17)).toBe(1);

      await addToCart('customer', [ids.platinum, ids.s17]);
      const second = await checkout('customer').expect(201);
      await patchRing({ stock: [] }).expect(200);
      await cancel('customer', second.body.id as string).expect(200);
      expect(await stock()).toEqual([expect.objectContaining({ quantity: 1 })]);
    });

    it('still cancels when the choice is no longer offered', async () => {
      await addToCart('customer', [ids.platinum, ids.s17]);
      const order = await checkout('customer').expect(201);
      const groups = optionGroups();
      groups[1].values = [groups[1].values[0], groups[1].values[2]];
      await patchRing({ stock: [], optionGroups: groups }).expect(200);

      await cancel('customer', order.body.id as string).expect(200);
      expect(await stock()).toEqual([]);
    });
  });

  it('never stores a negative quantity', async () => {
    await expect(
      context.db
        .update(productStock)
        .set({ quantity: sql`-1` })
        .where(eq(productStock.productId, ringId)),
    ).rejects.toThrow();
  });
});
