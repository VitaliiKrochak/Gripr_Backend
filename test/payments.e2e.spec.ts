import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { orders } from '../src/integrations/database/database.schema';
import {
  getLiqPayConfig,
  LIQPAY_CONFIG,
} from '../src/integrations/liqpay/liqpay.config';
import { CatalogFixture, createCatalog } from './support/catalog.fixtures';
import { placeOrder } from './support/order.fixtures';
import { cookieFor, createTestApp, TestContext } from './support/test.app';

interface Checkout {
  paymentId: string;
  type: string;
  amount: number;
  checkoutUrl: string;
  data: string;
  signature: string;
}

function callback(
  payload: object,
  privateKey = 'liqpay-private',
): { data: string; signature: string } {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64');
  const signature = createHash('sha3-256')
    .update(privateKey + data + privateKey)
    .digest('base64');
  return { data, signature };
}

describe('Payments (e2e)', () => {
  let context: TestContext;
  let catalog: CatalogFixture;
  const customer = cookieFor('customer');
  const admin = cookieFor('admin');

  beforeAll(async () => {
    context = await createTestApp();
    catalog = await createCatalog(context.app.getHttpServer());
  });

  afterAll(async () => {
    await context.close();
  });

  const server = () => context.app.getHttpServer();

  const startPayment = async (orderId: string): Promise<Checkout> =>
    (
      await request(server())
        .post(`/api/customers/me/orders/${orderId}/payments`)
        .set('Cookie', customer)
        .expect(201)
    ).body as Checkout;

  const postCallback = (payload: object) =>
    request(server())
      .post('/api/payments/liqpay/callback')
      .type('form')
      .send(callback(payload));

  it('pays an order through a verified, idempotent LiqPay callback', async () => {
    const order = await placeOrder(server(), catalog.earrings.id);
    const checkout = await startPayment(order.id);

    expect(checkout).toMatchObject({
      type: 'full',
      amount: order.total,
      checkoutUrl: 'https://www.liqpay.ua/api/3/checkout',
    });
    const payload = JSON.parse(
      Buffer.from(checkout.data, 'base64').toString(),
    ) as { rro_info: unknown };
    expect(payload.rro_info).toEqual({
      items: [
        {
          id: 777,
          amount: 1,
          price: order.total / 100,
          cost: order.total / 100,
        },
      ],
    });

    const success = {
      order_id: checkout.paymentId,
      status: 'sandbox',
      amount: order.total / 100,
      currency: 'UAH',
      payment_id: 42,
    };
    await postCallback(success).expect(200);
    await postCallback(success).expect(200);

    const paid = await request(server())
      .get(`/api/customers/me/orders/${order.id}`)
      .set('Cookie', customer)
      .expect(200);
    expect(paid.body).toMatchObject({
      status: 'paid',
      paidAmount: order.total,
    });

    await request(server())
      .post(`/api/customers/me/orders/${order.id}/payments`)
      .set('Cookie', customer)
      .expect(409);
  });

  it('rejects forged callbacks and ignores mismatched amounts', async () => {
    const order = await placeOrder(server(), catalog.earrings.id);
    const checkout = await startPayment(order.id);

    await request(server())
      .post('/api/payments/liqpay/callback')
      .type('form')
      .send({ data: callback({}).data, signature: 'forged' })
      .expect(400);

    await request(server())
      .post('/api/payments/liqpay/callback')
      .type('form')
      .send(
        callback(
          {
            order_id: checkout.paymentId,
            status: 'success',
            amount: order.total / 100,
            currency: 'UAH',
          },
          'liqpay-lab-private',
        ),
      )
      .expect(400);

    await postCallback({
      order_id: checkout.paymentId,
      status: 'success',
      amount: 1,
      currency: 'UAH',
    }).expect(200);

    const detail = await request(server())
      .get(`/api/orders/${order.id}`)
      .set('Cookie', admin)
      .expect(200);
    expect(detail.body).toMatchObject({
      status: 'pending_payment',
      paidAmount: 0,
    });
    expect(detail.body.payments).toEqual([
      expect.objectContaining({ status: 'failure', providerStatus: 'success' }),
    ]);
  });

  it('lets admins record manual payments', async () => {
    const order = await placeOrder(server(), catalog.ring.id);

    await request(server())
      .post(`/api/orders/${order.id}/payments`)
      .set('Cookie', customer)
      .send({ amount: 100 })
      .expect(403);

    const partial = await request(server())
      .post(`/api/orders/${order.id}/payments`)
      .set('Cookie', admin)
      .send({ amount: 100_000, note: 'Готівка в шоурумі' })
      .expect(201);
    expect(partial.body).toMatchObject({
      status: 'paid',
      paidAmount: 100_000,
    });
    expect(partial.body.payments).toEqual([
      expect.objectContaining({
        type: 'manual',
        merchant: 'gripr',
        provider: null,
      }),
    ]);

    const remainder = await startPayment(order.id);
    expect(remainder).toMatchObject({
      type: 'remainder',
      amount: order.total - 100_000,
    });
  });

  it('takes metal as a payment for a jewelry order', async () => {
    const order = await placeOrder(server(), catalog.ring.id);
    const pay = (body: object, orderId = order.id, cookie = admin) =>
      request(server())
        .post(`/api/orders/${orderId}/payments/metal`)
        .set('Cookie', cookie)
        .send(body);
    const silver = { family: 'silver', fineness: 925, weightGrams: 10 };

    await request(server())
      .put('/api/pricing/market-rates/XAG')
      .set('Cookie', admin)
      // 60 UAH per gram of pure silver.
      .send({ manualRate: 60 * 31.1034768 })
      .expect(200);

    await pay({ rows: [silver] }, order.id, customer).expect(403);
    await pay({ rows: [] }).expect(400);
    await pay({ rows: [{ ...silver, family: 'other' }] }).expect(400);
    // The value is calculated by the server: 9.25 g × 60 UAH × 0.9.
    await pay({ rows: [silver], amount: 49_951 }).expect(400);

    const partial = await pay({
      rows: [silver],
      note: 'Старий ланцюжок',
    }).expect(201);
    expect(partial.body).toMatchObject({ status: 'paid', paidAmount: 49_950 });
    expect(partial.body.payments).toMatchObject([
      {
        type: 'metal',
        status: 'success',
        provider: null,
        note: 'Старий ланцюжок',
        metal: { deduction: 0.1, total: 49_950, rows: [silver] },
      },
    ]);

    const seen = await request(server())
      .get(`/api/customers/me/orders/${order.id}`)
      .set('Cookie', customer)
      .expect(200);
    expect(seen.body.payments[0].metal).toEqual({ rows: [silver] });
    expect(seen.body.payments[0]).not.toHaveProperty('note');

    const due = order.total - 49_950;
    expect(await startPayment(order.id)).toMatchObject({
      type: 'remainder',
      amount: due,
    });

    const valuable = { ...silver, manualValue: order.total * 2 };
    await pay({ rows: [valuable], amount: due + 1 }).expect(409);
    const full = await pay({ rows: [valuable] }).expect(201);
    expect(full.body).toMatchObject({
      paidAmount: order.total,
      nextPayment: null,
    });
    await pay({ rows: [silver] }).expect(409);

    const summary = await request(server())
      .get('/api/dashboard/summary')
      .set('Cookie', admin)
      .expect(200);
    expect(summary.body.revenue).toMatchObject({
      metal: order.total,
      metalLast30Days: order.total,
    });
    expect(summary.body.revenue.total).toBeGreaterThan(order.total);
  });

  it('refuses online payment for a store without a LiqPay account', async () => {
    const config = getLiqPayConfig();
    const withoutLab = await createTestApp([
      [
        LIQPAY_CONFIG,
        { ...config, merchants: { ...config.merchants, lab: null } },
      ],
    ]);

    try {
      const app = withoutLab.app.getHttpServer();
      const fixture = await createCatalog(app);
      const order = await placeOrder(app, fixture.earrings.id);
      await withoutLab.db
        .update(orders)
        .set({ store: 'lab' })
        .where(eq(orders.id, order.id));

      await request(app)
        .post(`/api/customers/me/orders/${order.id}/payments`)
        .set('Cookie', customer)
        .expect(409);
    } finally {
      await withoutLab.close();
    }
  });
});
