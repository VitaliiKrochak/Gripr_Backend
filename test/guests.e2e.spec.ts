import { eq } from 'drizzle-orm';
import request from 'supertest';
import {
  customers,
  customProposals,
  customRequests,
  messages,
  orders,
  orderStatusHistory,
  printRequests,
} from '../src/integrations/database/database.schema';
import type { LabSpecification } from '../src/integrations/database/database.schema';
import { CustomersService } from '../src/modules/customers/customers.service';
import { OrderClaimService } from '../src/modules/orders/order.claim.service';
import { CatalogFixture, createCatalog } from './support/catalog.fixtures';
import { actor, uploadedImage } from './support/guest.fixtures';
import {
  addUser,
  cookieFor,
  createTestApp,
  TestContext,
  USERS,
} from './support/test.app';

const ME = '/api/customers/me';
const HOUR_MS = 3_600_000;
let phones = 380_990_000_000;
const newPhone = () => String((phones += 1));

describe('Guests (e2e)', () => {
  let context: TestContext;
  let catalog: CatalogFixture;
  const server = () => context.app.getHttpServer();
  const newGuest = () => {
    const added = addUser();
    return { ...added, ...actor(context, added.id, added.cookie) };
  };
  const newCustomer = (phone = newPhone()) => {
    const added = addUser(phone);
    return { ...added, phone, ...actor(context, added.id, added.cookie) };
  };
  const staff = () => actor(context, USERS.admin.id, cookieFor('admin'));

  beforeAll(async () => {
    context = await createTestApp();
    catalog = await createCatalog(server());
  });

  afterAll(async () => {
    await context.close();
  });

  describe('access', () => {
    it('lets a guest use the shop', async () => {
      const guest = actor(context, USERS.guest.id, cookieFor('guest'));
      expect(await guest.profile()).toMatchObject({
        id: USERS.guest.id,
        isGuest: true,
        phone: null,
      });

      for (const path of ['cart', 'orders', 'custom-requests']) {
        await guest.get(`${ME}/${path}`).expect(200);
      }

      await guest.get(`${ME}/print-requests`).expect(200);
      await guest.post(`${ME}/uploads/signature`).expect(200);
      await guest
        .post(`${ME}/print-files`, { fileName: 'a.stl', sizeBytes: 10 })
        .expect(201);
      // Allowed in, then refused for the missing parameters.
      await guest.get('/api/delivery/cities').expect(400);
      await guest.get('/api/delivery/warehouses').expect(400);
    });

    it('asks a guest to sign in for favorites and the profile', async () => {
      const guest = newGuest();
      const product = `${ME}/favorites/${catalog.ring.id}`;

      for (const call of [
        () => guest.get(`${ME}/favorites`),
        () => guest.put(product),
        () => guest.delete(product),
        () => guest.patch(ME, { firstName: 'Олена' }),
        () => guest.post(`${ME}/merge-guest`, { guestAccessToken: 'x' }),
        () => guest.post(`${ME}/claim-order`, { number: '1001' }),
      ]) {
        const refused = await call().expect(403);
        expect(refused.body.message).toBe('Sign in to use this feature');
      }

      for (const url of ['orders', 'customers', 'dashboard/summary']) {
        await guest.get(`/api/${url}`).expect(403);
      }
    });

    it('never shows the data of another guest', async () => {
      const guest = newGuest();
      const other = actor(
        context,
        USERS.otherGuest.id,
        cookieFor('otherGuest'),
      );
      await guest.addToCart(catalog.ring.id);
      const [line] = await guest.cart();
      const phone = newPhone();
      const { id: orderId } = await newOrder(guest, phone);
      const custom = await guest
        .customRequest({ contactPhone: phone })
        .expect(201);
      const customId = custom.body.id as string;
      const fileId = await guest.file();
      const printId = await guest.printDraft(fileId);

      for (const path of [
        `orders/${orderId}`,
        `orders/${orderId}/files`,
        `orders/${orderId}/messages`,
        `custom-requests/${customId}`,
        `custom-requests/${customId}/messages`,
        `print-requests/${printId}`,
        `print-requests/${printId}/messages`,
        `print-files/${fileId}`,
      ]) {
        await guest.get(`${ME}/${path}`).expect(200);
        await other.get(`${ME}/${path}`).expect(404);
      }

      await other.post(`${ME}/orders/${orderId}/payments`).expect(404);
      await other.post(`${ME}/orders/${orderId}/cancel`).expect(404);
      await other.post(`${ME}/orders/${orderId}/model/approve`).expect(404);
      await other.submitPrint(printId, { contactPhone: phone }).expect(404);
      await other.delete(`${ME}/cart/items/${line.id}`).expect(404);
      await guest.post(`${ME}/orders/${orderId}/payments`).expect(201);
    });
  });

  /** Keeps the cart line of the test: the order uses another product. */
  async function newOrder(
    guest: ReturnType<typeof newGuest>,
    phone: string,
  ): Promise<{ id: string; number: number; reference: string }> {
    const before = await guest.cart();
    const order = await guest.order(catalog.ring.id, phone);

    for (const line of before) {
      await guest.addToCart(line.productId, { quantity: line.quantity });
    }

    return order as unknown as {
      id: string;
      number: number;
      reference: string;
    };
  }

  it('needs a phone for orders and requests, not for a cart or draft', async () => {
    const guest = newGuest();
    await guest.addToCart(catalog.ring.id);
    const printId = await guest.printDraft(await guest.file());

    for (const body of [{}, { contactPhone: '123' }]) {
      await guest.checkout(body).expect(400);
      await guest.customRequest(body).expect(400);
      await guest.submitPrint(printId, body).expect(400);
    }

    const contact = {
      contactPhone: '050 111 22 33',
      contactMethod: 'telegram',
      contactValue: 'ivan_petrenko',
    };
    const saved = { ...contact, contactPhone: '380501112233' };
    expect((await guest.checkout(contact).expect(201)).body).toMatchObject(
      saved,
    );
    const custom = await guest.customRequest(contact).expect(201);
    expect(custom.body).toMatchObject(saved);
    const print = await guest.submitPrint(printId, contact).expect(200);
    expect(print.body).toMatchObject(saved);

    // The phone of the request is enough to accept its proposal.
    await staff()
      .post(`/api/custom-requests/${custom.body.id}/proposals`, {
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
      })
      .expect(200);
    await guest
      .post(`${ME}/custom-requests/${custom.body.id}/accept`, {
        contactName: 'Олена',
        delivery: {
          cityRef: 'c',
          cityName: 'Київ',
          warehouseRef: 'w',
          warehouseName: '1',
        },
      })
      .expect(200);
  });

  it('turns a guest who adds a phone into a customer, never back', async () => {
    const service = context.app.get(CustomersService);
    const { user } = addUser();
    expect(await service.ensure(user)).toMatchObject({ isGuest: true });
    const phone = newPhone();
    const linked = { ...user, phone, is_anonymous: false };
    expect(await service.ensure(linked)).toMatchObject({
      isGuest: false,
      phone,
    });
    expect(await service.ensure(user)).toMatchObject({ isGuest: false, phone });
    expect(Object.keys(await service.ensure(user))).not.toEqual(
      expect.arrayContaining(['mergedInto']),
    );
  });

  describe('merging', () => {
    const merge = (
      account: ReturnType<typeof newCustomer>,
      guestAccessToken: string,
    ) => account.post(`${ME}/merge-guest`, { guestAccessToken });

    it('moves everything to the account', async () => {
      const guest = newGuest();
      const account = newCustomer();
      const phone = newPhone();
      const order = await newOrder(guest, phone);
      const custom = await guest
        .customRequest({ contactPhone: phone, contactMethod: 'viber' })
        .expect(201);
      const customId = custom.body.id as string;
      await guest
        .post(`${ME}/custom-requests/${customId}/messages`, { body: 'Вітаю' })
        .expect((response) => expect(response.status).toBeLessThan(300));
      const fileId = await guest.file();
      const printId = await guest.printDraft(fileId);
      await guest.addToCart(catalog.earrings.id);
      await context.db
        .update(customers)
        .set({
          deliveryCityRef: 'guest-city',
          deliveryCityName: 'Львів',
          deliveryWarehouseRef: 'guest-warehouse',
          deliveryWarehouseName: '2',
        })
        .where(eq(customers.id, guest.id));

      const merged = await merge(account, guest.token).expect(200);
      expect(merged.body).toEqual(await profileLike(account));
      expect(merged.body).toMatchObject({
        id: account.id,
        isGuest: false,
        phone: account.phone,
        contactMethod: 'viber',
        contactValue: phone,
        deliveryCityRef: 'guest-city',
      });

      for (const path of [
        `orders/${order.id}`,
        `custom-requests/${customId}`,
        `print-requests/${printId}`,
        `print-files/${fileId}`,
      ]) {
        await account.get(`${ME}/${path}`).expect(200);
      }

      expect(await account.cart()).toMatchObject([
        { productId: catalog.earrings.id, quantity: 1 },
      ]);

      for (const rows of [
        await context.db
          .select()
          .from(messages)
          .where(eq(messages.authorId, guest.id)),
        await context.db
          .select()
          .from(orderStatusHistory)
          .where(eq(orderStatusHistory.changedBy, guest.id)),
      ]) {
        expect(rows).toEqual([]);
      }

      const [message] = await context.db
        .select()
        .from(messages)
        .where(eq(messages.customRequestId, customId));
      expect(message.authorId).toBe(account.id);

      // Repeating changes nothing; another account cannot take it.
      await merge(account, guest.token).expect(200);
      expect(await account.cart()).toHaveLength(1);
      await merge(newCustomer(), guest.token).expect(409);

      // The old token still works at Supabase but can save nothing.
      for (const call of [
        () => guest.get(ME),
        () => guest.post(`${ME}/cart/items`, { productId: catalog.ring.id }),
        () => guest.customRequest({ contactPhone: phone }),
        () => guest.post(`${ME}/print-requests`),
        () =>
          guest.post(`${ME}/print-files`, { fileName: 'a.stl', sizeBytes: 1 }),
      ]) {
        await call().expect(409);
      }

      const list = await staff().get('/api/customers?pageSize=100').expect(200);
      const listed = (list.body.items as Array<{ id: string }>).map(
        (item) => item.id,
      );
      expect(listed).toContain(account.id);
      expect(listed).not.toContain(guest.id);
    });

    it('adds equal cart lines together and keeps the filled fields', async () => {
      const guest = newGuest();
      const account = newCustomer();
      const { gold, size175, engraving } = catalog.values;
      await account.addToCart(catalog.ring.id, {
        optionValueIds: [gold, size175],
        quantity: 7,
      });
      await account.patch(ME, { contactMethod: 'phone' }).expect(200);
      await guest.addToCart(catalog.ring.id, {
        optionValueIds: [size175, gold],
        quantity: 6,
      });
      await guest.addToCart(catalog.ring.id, {
        optionValueIds: [size175, gold, engraving],
        engravingText: 'Олена',
      });
      await context.db
        .update(customers)
        .set({ contactMethod: 'viber', contactValue: newPhone() })
        .where(eq(customers.id, guest.id));

      await merge(account, guest.token).expect(200);
      const cart = await account.cart();
      expect(cart.map((line) => line.quantity).sort((a, b) => a - b)).toEqual([
        1, 10,
      ]);
      expect(await account.profile()).toMatchObject({
        contactMethod: 'phone',
        contactValue: account.phone,
      });
    });

    it('accepts only the token of a guest', async () => {
      const account = newCustomer();
      const linked = newGuest();
      await linked.profile();
      // This guest became a customer; an old anonymous token must not move it.
      await context.db
        .update(customers)
        .set({ isGuest: false })
        .where(eq(customers.id, linked.id));

      for (const token of [
        account.token,
        newCustomer().token,
        linked.token,
        'expired',
        '',
      ]) {
        await merge(account, token).expect(400);
      }

      // A guest who saved nothing.
      await merge(account, newGuest().token).expect(200);
    });

    it('accepts images uploaded as a guest after signing in', async () => {
      const guest = newGuest();
      const account = newCustomer();
      const referenceImages = [uploadedImage(guest.id)];
      await guest.profile();
      await account.customRequest({ referenceImages }).expect(400);
      await merge(account, guest.token).expect(200);
      const created = await account
        .customRequest({ referenceImages })
        .expect(201);
      const thread = `${ME}/custom-requests/${created.body.id}/messages`;
      await account
        .post(thread, { attachments: referenceImages })
        .expect((response) => expect(response.status).toBeLessThan(300));
      await account
        .post(thread, { attachments: [uploadedImage(newGuest().id)] })
        .expect(400);
    });
  });

  async function profileLike(account: ReturnType<typeof newCustomer>) {
    return { ...(await account.profile()), updatedAt: expect.any(String) };
  }

  describe('claiming an order', () => {
    const claim = (
      account: ReturnType<typeof newCustomer>,
      number: string | number,
    ) => account.post(`${ME}/claim-order`, { number: String(number) });

    it('moves the order with its requests, files, and messages', async () => {
      const guest = newGuest();
      const account = newCustomer();
      const order = await newOrder(guest, account.phone);
      const [customFile, jewelryFile, proposalFile, printFile, otherFile] = [
        await guest.file(),
        await guest.file(),
        await guest.file(),
        await guest.file(),
        await guest.file(),
      ];
      const custom = await guest
        .customRequest({ contactPhone: account.phone })
        .expect(201);
      const customId = custom.body.id as string;
      const kept = await guest
        .customRequest({ contactPhone: account.phone })
        .expect(201);
      const printId = await guest.printDraft(printFile);
      const lab = (id: string) =>
        ({ sourceFile: { id, name: 'a' } }) as LabSpecification;
      await context.db
        .update(customRequests)
        .set({
          orderId: order.id,
          labSpecification: lab(customFile),
          modelFiles: [{ id: jewelryFile, name: 'a' }],
        })
        .where(eq(customRequests.id, customId));
      await context.db.insert(customProposals).values({
        requestId: customId,
        version: 1,
        title: 'Модель',
        labSpecification: lab(proposalFile),
        requiresModel: true,
        modelPrice: 1,
        productPrice: 0,
        productionPrepayment: 0,
        productionDaysMin: 1,
        productionDaysMax: 1,
        createdBy: USERS.admin.id,
      });
      await context.db
        .update(printRequests)
        .set({ orderId: order.id, status: 'ordered' })
        .where(eq(printRequests.id, printId));

      const author = { authorId: guest.id, authorRole: 'customer' as const };
      await context.db.insert(messages).values([
        { ...author, orderId: order.id },
        { ...author, customRequestId: customId },
        { ...author, printRequestId: printId },
        { ...author, customRequestId: kept.body.id as string },
      ]);

      const claimed = await claim(
        account,
        order.reference.toLowerCase(),
      ).expect(200);
      expect(claimed.body.id).toBe(order.id);
      // The caller's own order is simply returned.
      await claim(account, order.number).expect(200);

      await account.get(`${ME}/custom-requests/${customId}`).expect(200);
      await account.get(`${ME}/print-requests/${printId}`).expect(200);
      for (const id of [customFile, jewelryFile, proposalFile, printFile]) {
        await account.get(`${ME}/print-files/${id}`).expect(200);
      }
      await account.get(`${ME}/print-files/${otherFile}`).expect(404);
      await guest.get(`${ME}/orders/${order.id}`).expect(404);
      await guest.get(`${ME}/custom-requests/${kept.body.id}`).expect(200);

      const written = await context.db
        .select()
        .from(messages)
        .where(eq(messages.authorId, guest.id));
      expect(written.map((row) => row.customRequestId)).toEqual([kept.body.id]);
      const history = await context.db
        .select()
        .from(orderStatusHistory)
        .where(eq(orderStatusHistory.orderId, order.id));
      expect(history.map((row) => row.changedBy)).toEqual([account.id]);
    });

    it('gives one answer for every wrong number', async () => {
      const account = newCustomer();
      const foreignPhone = await newOrder(newGuest(), newPhone());
      const wrongStore = await newOrder(newGuest(), account.phone);
      // A customer typed this phone: not a guest order.
      const owner = newCustomer();
      const owned = await owner.order(catalog.ring.id, account.phone);

      await claim(account, 'GR-').expect(400);
      await claim(account, 'XX-1001').expect(400);

      for (const number of [
        foreignPhone.number,
        `LAB-${wrongStore.number}`,
        owned.number as number,
        999_999,
      ]) {
        const failed = await claim(account, number).expect(404);
        expect(failed.body.message).toBe('Order not found');
      }
    });

    it('allows five failures an hour', async () => {
      const account = newCustomer();
      const order = await newOrder(newGuest(), account.phone);

      for (let attempt = 1; attempt <= 5; attempt += 1) {
        await claim(account, 999_999).expect(404);
      }

      await claim(account, order.number).expect(429);
      const service = context.app.get(OrderClaimService);
      const later = (ms: number) => new Date(Date.now() + ms);
      await expect(
        service.claim(account.user, '1', later(HOUR_MS - 60_000)),
      ).rejects.toMatchObject({ status: 429 });
      const claimed = await service.claim(
        account.user,
        String(order.number),
        later(HOUR_MS + 1000),
      );
      expect(claimed.id).toBe(order.id);

      const [row] = await context.db
        .select()
        .from(customers)
        .where(eq(customers.id, account.id));
      expect(row).toMatchObject({ claimFailures: 0, claimFailuresSince: null });
    });
  });

  it('shows staff who is a guest and which unpaid orders hold a piece', async () => {
    const guest = newGuest();
    const phone = newPhone();
    const holding = await guest.order(catalog.earrings.id, phone);
    const madeToOrder = await guest.order(catalog.ring.id, phone);
    const paid = await guest.order(catalog.earrings.id, phone);
    await context.db
      .update(orders)
      .set({ paidAmount: 100 })
      .where(eq(orders.id, paid.id));
    const custom = await guest
      .customRequest({ contactPhone: phone })
      .expect(201);
    const printId = await guest.printDraft(await guest.file());
    await guest.submitPrint(printId, { contactPhone: phone }).expect(200);
    const admin = staff();

    const isGuestIn = async (url: string) =>
      (await admin.get(url)).body as unknown;
    for (const url of [
      `orders/${holding.id}`,
      `custom-requests/${custom.body.id}`,
      `print-requests/${printId}`,
    ]) {
      expect(await isGuestIn(`/api/${url}`)).toMatchObject({
        customer: { id: guest.id, isGuest: true },
      });
    }
    expect(await isGuestIn(`/api/customers/${guest.id}`)).toMatchObject({
      isGuest: true,
    });

    for (const [url, entry] of [
      ['custom-requests', { customer: { isGuest: true } }],
      ['print-requests', { customer: { isGuest: true } }],
      ['customers', { isGuest: true }],
      ['orders', { isGuest: true }],
    ] as const) {
      const { items } = (await isGuestIn(`/api/${url}?pageSize=100`)) as {
        items: Array<{ id: string }>;
      };
      const ids: Record<string, string> = {
        'custom-requests': custom.body.id as string,
        'print-requests': printId,
        customers: guest.id,
        orders: holding.id,
      };
      expect(items.find((item) => item.id === ids[url])).toMatchObject(entry);
    }

    const list = await isGuestIn('/api/orders?holdsStock=true');
    expect((list as { items: Array<{ id: string }> }).items).toEqual([
      expect.objectContaining({ id: holding.id }),
    ]);
    const all = await isGuestIn('/api/orders?holdsStock=false&pageSize=100');
    expect(
      (all as { items: Array<{ id: string }> }).items.map((item) => item.id),
    ).toContain(madeToOrder.id);

    const count = async () =>
      (
        await request(server())
          .get('/api/dashboard/summary')
          .set('Cookie', cookieFor('admin'))
          .expect(200)
      ).body.customers as number;
    const before = await count();
    await newGuest().profile();
    expect(await count()).toBe(before);
    await newCustomer().profile();
    expect(await count()).toBe(before + 1);
  });
});
