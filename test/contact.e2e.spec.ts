import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import {
  customers,
  printFiles,
  printRequests,
} from '../src/integrations/database/database.schema';
import { CatalogFixture, createCatalog } from './support/catalog.fixtures';
import { DELIVERY } from './support/order.fixtures';
import {
  cookieFor,
  createTestApp,
  TestContext,
  TestUser,
  USERS,
} from './support/test.app';

const PHONE = USERS.customer.phone;
const OTHER_PHONE = '380671112233';

/** What customers send and what is saved. */
const CONTACTS = [
  [{ contactMethod: 'phone', contactValue: '067 111 22 33' }, OTHER_PHONE],
  [
    { contactMethod: 'telegram', contactValue: '@ivan_petrenko' },
    'ivan_petrenko',
  ],
  [{ contactMethod: 'viber' }, PHONE],
] as const;

const WRONG = [
  { contactMethod: 'phone', contactValue: '@ivan_petrenko' },
  { contactMethod: 'telegram', contactValue: 'abc' },
  { contactMethod: 'viber', contactValue: '12345' },
  { contactMethod: 'signal', contactValue: PHONE },
  { contactValue: PHONE },
];

describe('Preferred contact (e2e)', () => {
  let context: TestContext;
  let catalog: CatalogFixture;
  const customer = cookieFor('customer');
  const other = cookieFor('otherCustomer');
  const admin = cookieFor('admin');
  const server = () => context.app.getHttpServer();
  const get = (url: string, cookie = customer) =>
    request(server()).get(url).set('Cookie', cookie);
  const post = (url: string, body: object = {}, cookie = customer) =>
    request(server()).post(url).set('Cookie', cookie).send(body);
  const idOf = (response: { body: unknown }) =>
    (response.body as { id: string }).id;
  const me = async () =>
    (await get('/api/customers/me').expect(200)).body as object;

  const fillCart = () =>
    post('/api/customers/me/cart/items', { productId: catalog.ring.id }).expect(
      200,
    );
  const checkout = (body: object) =>
    post('/api/customers/me/orders', {
      contactName: 'Олена',
      delivery: DELIVERY,
      ...body,
    });
  const customRequest = (body: object) =>
    post('/api/customers/me/custom-requests', {
      productType: 'ring',
      description: 'Каблучка з сапфіром у вінтажному стилі',
      ...body,
    });
  const accept = (id: string, body: object = {}) =>
    post(`/api/customers/me/custom-requests/${id}/accept`, {
      contactName: 'Олена',
      delivery: DELIVERY,
      ...body,
    });

  async function quoted(contact: object): Promise<string> {
    const id = idOf(await customRequest(contact).expect(201));
    await post(
      `/api/custom-requests/${id}/proposals`,
      {
        title: 'Каблучка',
        specification: {
          productType: 'ring',
          metalMode: 'recommend',
          stoneMode: 'none',
          stones: [],
        },
        requiresModel: false,
        productPrice: 1_000_000,
        productionPrepayment: 0,
        productionDaysMin: 10,
        productionDaysMax: 14,
      },
      admin,
    ).expect(200);
    return id;
  }

  async function acceptedOrder(id: string, body: object = {}) {
    const accepted = await accept(id, body).expect(200);
    const { orderId } = accepted.body as { orderId: string };
    return (await get(`/api/customers/me/orders/${orderId}`).expect(200))
      .body as object;
  }

  /** A draft with a model that staff measure, so it can be submitted. */
  async function printDraft(user: TestUser = 'customer'): Promise<string> {
    const fileId = randomUUID();
    await get('/api/customers/me', cookieFor(user)).expect(200);
    await context.db.insert(printFiles).values({
      id: fileId,
      customerId: USERS[user].id,
      fileName: 'model.step',
      extension: 'step',
      sizeBytes: 1,
      storagePath: `${fileId}.step`,
      status: 'manual',
    });
    return idOf(
      await post(
        '/api/customers/me/print-requests',
        { rightsConfirmed: true, items: [{ fileId }] },
        cookieFor(user),
      ).expect(201),
    );
  }
  const submit = (id: string) =>
    request(server())
      .post(`/api/customers/me/print-requests/${id}/submit`)
      .set('Cookie', customer);

  beforeAll(async () => {
    context = await createTestApp();
    catalog = await createCatalog(server());
  });

  afterAll(async () => {
    await context.close();
  });

  beforeEach(async () => {
    await context.db
      .update(customers)
      .set({ contactMethod: null, contactValue: null });
  });

  it.each(CONTACTS)('saves %j on every route', async (sent, contactValue) => {
    const contact = { contactMethod: sent.contactMethod, contactValue };
    const forget = () =>
      context.db.update(customers).set({ contactMethod: null });

    const profile = await request(server())
      .patch('/api/customers/me')
      .set('Cookie', customer)
      .send(sent)
      .expect(200);
    expect(profile.body).toMatchObject(contact);
    expect(await me()).toMatchObject(contact);

    await forget();
    await fillCart();
    const order = await checkout(sent).expect(201);
    expect(order.body).toMatchObject({ ...contact, contactPhone: PHONE });
    expect(await me()).toMatchObject(contact);

    await forget();
    const created = await customRequest(sent).expect(201);
    expect(created.body).toMatchObject({ ...contact, contactPhone: PHONE });
    expect(await me()).toMatchObject(contact);

    const id = await quoted({});
    await forget();
    expect(await acceptedOrder(id, sent)).toMatchObject(contact);
    expect(await me()).toMatchObject(contact);

    await forget();
    const submitted = await submit(await printDraft())
      .send(sent)
      .expect(200);
    expect(submitted.body).toMatchObject({ ...contact, contactPhone: PHONE });
    expect(await me()).toMatchObject(contact);

    for (const [url, saved] of [
      ['orders', order],
      ['custom-requests', created],
      ['print-requests', submitted],
    ] as const) {
      const details = await get(`/api/${url}/${idOf(saved)}`, admin).expect(
        200,
      );
      expect(details.body).toMatchObject({
        ...contact,
        customer: { id: USERS.customer.id, phone: PHONE },
      });
      const list = await get(`/api/${url}?pageSize=100`, admin).expect(200);
      expect(
        (list.body.items as Array<{ id: string }>).find(
          (item) => item.id === idOf(saved),
        ),
      ).toMatchObject(contact);
      await get(`/api/customers/me/${url}/${idOf(saved)}`, other).expect(404);
    }
  });

  it('refuses a wrong value and a value without a method', async () => {
    await fillCart();
    const id = await quoted({});
    const draft = await printDraft();

    for (const wrong of WRONG) {
      await request(server())
        .patch('/api/customers/me')
        .set('Cookie', customer)
        .send(wrong)
        .expect(400);
      await checkout(wrong).expect(400);
      await customRequest(wrong).expect(400);
      await accept(id, wrong).expect(400);
      await submit(draft).send(wrong).expect(400);
    }

    await customRequest({ contactPhone: '123' }).expect(400);
    await submit(draft).send({ contactPhone: '123' }).expect(400);
    expect(await me()).toMatchObject({ contactMethod: null });
  });

  it('uses the sent phone for a method without a value', async () => {
    const created = await customRequest({
      contactMethod: 'viber',
      contactPhone: '+38 067 111 22 33',
    }).expect(201);
    expect(created.body).toMatchObject({
      contactPhone: OTHER_PHONE,
      contactMethod: 'viber',
      contactValue: OTHER_PHONE,
    });
  });

  it('copies the contact of a request to its order unless it is changed', async () => {
    const contact = {
      contactMethod: 'telegram',
      contactValue: 'ivan_petrenko',
      contactPhone: OTHER_PHONE,
    };
    expect(await acceptedOrder(await quoted(contact))).toMatchObject(contact);
    expect(
      await acceptedOrder(await quoted(contact), {
        contactMethod: 'viber',
        contactPhone: PHONE,
      }),
    ).toMatchObject({
      contactMethod: 'viber',
      contactValue: PHONE,
      contactPhone: PHONE,
    });
  });

  it('submits a print request without a body and keeps its contact', async () => {
    const id = await printDraft();
    const first = await submit(id).expect(200);
    expect(first.body).toMatchObject({
      contactMethod: null,
      contactValue: null,
      contactPhone: PHONE,
    });

    const returnForChanges = () =>
      context.db
        .update(printRequests)
        .set({ status: 'changes_requested' })
        .where(eq(printRequests.id, id));
    await returnForChanges();
    const contact = {
      contactMethod: 'telegram',
      contactValue: 'ivan_petrenko',
    };
    await submit(id)
      .send({ ...contact, contactPhone: OTHER_PHONE })
      .expect(200);
    await returnForChanges();
    const again = await submit(id).expect(200);
    expect(again.body).toMatchObject({ ...contact, contactPhone: OTHER_PHONE });
  });

  it('does not rewrite an order when the profile changes', async () => {
    await fillCart();
    const order = await checkout({
      contactMethod: 'telegram',
      contactValue: 'ivan_petrenko',
    }).expect(201);
    const patch = (body: object) =>
      request(server())
        .patch('/api/customers/me')
        .set('Cookie', customer)
        .send(body)
        .expect(200);
    await patch({ firstName: 'Олена' });
    expect(await me()).toMatchObject({ contactMethod: 'telegram' });
    await patch({ contactMethod: null });
    expect(await me()).toMatchObject({
      contactMethod: null,
      contactValue: null,
      firstName: 'Олена',
    });
    const saved = await get(`/api/customers/me/orders/${idOf(order)}`).expect(
      200,
    );
    expect(saved.body).toMatchObject({ contactValue: 'ivan_petrenko' });
  });

  it('finds orders by username and shows orders without a contact', async () => {
    await fillCart();
    const named = await checkout({
      contactMethod: 'telegram',
      contactValue: 'unique_goldsmith',
    }).expect(201);
    await fillCart();
    const plain = await checkout({}).expect(201);
    expect(plain.body).toMatchObject({
      contactMethod: null,
      contactValue: null,
    });

    for (const q of ['@unique_goldsmith', 'Unique_gold']) {
      const found = await get(
        `/api/orders?q=${encodeURIComponent(q)}`,
        admin,
      ).expect(200);
      expect(found.body.items).toEqual([
        expect.objectContaining({ id: idOf(named) }),
      ]);
    }

    const nothing = await get('/api/orders?q=%40', admin).expect(200);
    expect(nothing.body.total).toBe(0);
  });
});
