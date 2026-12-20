import { eq } from 'drizzle-orm';
import { CloudinaryService } from '../src/integrations/cloudinary/cloudinary.service';
import {
  cartItems,
  customers,
  customRequests,
  messages,
  orderItems,
  printFiles,
} from '../src/integrations/database/database.schema';
import { GuestCleanupService } from '../src/modules/customers/guest.cleanup.service';
import { CatalogFixture, createCatalog } from './support/catalog.fixtures';
import { actor, uploadedImage } from './support/guest.fixtures';
import { addUser, createTestApp, TestContext } from './support/test.app';

const ME = '/api/customers/me';
const PHONE = '380671112233';
const folder = (id: string) => `jewelry/custom-requests/${id}`;
const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000);

describe('Guest cleanup (e2e)', () => {
  let context: TestContext;
  let catalog: CatalogFixture;
  let cleanup: GuestCleanupService;
  let deleteFolder: jest.SpyInstance<Promise<void>, [string]>;
  const newGuest = () => {
    const added = addUser();
    return { ...added, ...actor(context, added.id, added.cookie) };
  };
  const newCustomer = () => {
    const added = addUser(PHONE);
    return { ...added, ...actor(context, added.id, added.cookie) };
  };
  const exists = async (id: string) =>
    (
      await context.db
        .select({ id: customers.id })
        .from(customers)
        .where(eq(customers.id, id))
    ).length === 1;
  /** Moves the last activity of the profile into the past. */
  const age = (id: string, days: number) =>
    context.db
      .update(customers)
      .set({ updatedAt: daysFromNow(-days) })
      .where(eq(customers.id, id));

  beforeAll(async () => {
    context = await createTestApp();
    catalog = await createCatalog(context.app.getHttpServer());
    cleanup = context.app.get(GuestCleanupService);
    deleteFolder = jest
      .spyOn(context.app.get(CloudinaryService), 'deleteFolder')
      .mockResolvedValue();
  });

  beforeEach(() => {
    deleteFolder.mockReset().mockResolvedValue();
    context.supabaseAdmin.deleteUser.mockReset().mockResolvedValue();
    context.supabaseAdmin.anonymousUsers.mockReset().mockResolvedValue([]);
    context.supabaseAdmin.isConfigured.mockReset().mockReturnValue(true);
  });

  afterAll(async () => {
    await context.close();
  });

  it('removes a guest 30 days after the last activity', async () => {
    const guest = newGuest();
    const customer = newCustomer();
    await customer.profile();
    await guest.addToCart(catalog.ring.id);
    const fileId = await guest.file();
    await guest.printDraft(fileId);

    expect(await cleanup.cleanup(daysFromNow(29))).toMatchObject({
      guests: 0,
    });
    expect(await exists(guest.id)).toBe(true);

    expect(await cleanup.cleanup(daysFromNow(31))).toEqual({
      guests: 1,
      users: 1,
    });
    expect(await exists(guest.id)).toBe(false);
    expect(await exists(customer.id)).toBe(true);
    expect(deleteFolder.mock.calls).toEqual([[folder(guest.id)]]);
    expect(context.supabaseAdmin.deleteUser.mock.calls).toEqual([[guest.id]]);
    // Left for the model file cleanup, which also removes the stored file.
    const [file] = await context.db
      .select()
      .from(printFiles)
      .where(eq(printFiles.id, fileId));
    expect(file.customerId).toBeNull();
  });

  it('keeps a guest who came back or has a recent cart, draft, or file', async () => {
    const back = newGuest();
    await back.profile();
    const cart = newGuest();
    await cart.addToCart(catalog.ring.id);
    await context.db
      .update(cartItems)
      .set({ createdAt: daysFromNow(-60) })
      .where(eq(cartItems.customerId, cart.id));
    const draft = newGuest();
    const oldFile = await draft.file();
    await draft.printDraft(oldFile);
    await context.db
      .update(printFiles)
      .set({ updatedAt: daysFromNow(-60) })
      .where(eq(printFiles.id, oldFile));
    const file = newGuest();
    await file.file();

    for (const guest of [cart, draft, file]) {
      await age(guest.id, 60);
    }

    await cleanup.cleanup();

    for (const guest of [back, cart, draft, file]) {
      expect(await exists(guest.id)).toBe(true);
    }

    await cleanup.cleanup(daysFromNow(31));
  });

  it('never removes a guest with an order or request', async () => {
    const ordered = newGuest();
    await ordered.order(catalog.ring.id, PHONE);
    const custom = newGuest();
    await custom.profile();
    await custom.customRequest({ contactPhone: PHONE }).expect(201);
    const print = newGuest();
    const printId = await print.printDraft(await print.file());
    await print.submitPrint(printId, { contactPhone: PHONE }).expect(200);

    expect(await cleanup.cleanup(daysFromNow(365))).toMatchObject({
      guests: 0,
    });

    for (const guest of [ordered, custom, print]) {
      expect(await exists(guest.id)).toBe(true);
    }
  });

  it('removes a moved guest but keeps the images', async () => {
    const guest = newGuest();
    const account = newCustomer();
    await guest.profile();
    const created = await guest
      .customRequest({
        contactPhone: PHONE,
        referenceImages: [uploadedImage(guest.id)],
      })
      .expect(201);
    await account
      .post(`${ME}/merge-guest`, { guestAccessToken: guest.token })
      .expect(200);

    await cleanup.cleanup(daysFromNow(29));
    expect(await exists(guest.id)).toBe(true);
    await cleanup.cleanup(daysFromNow(31));
    expect(await exists(guest.id)).toBe(false);
    expect(deleteFolder).not.toHaveBeenCalled();
    expect(context.supabaseAdmin.deleteUser).toHaveBeenCalledWith(guest.id);
    await account.get(`${ME}/custom-requests/${created.body.id}`).expect(200);
  });

  it('keeps images that claimed orders, requests, or messages still use', async () => {
    const account = newCustomer();
    await account.profile();
    const uses = [newGuest(), newGuest(), newGuest()];
    const unused = newGuest();

    for (const guest of [...uses, unused]) await guest.profile();

    const [inRequest, inMessage, inItem] = uses.map((guest) =>
      uploadedImage(guest.id),
    );
    // Stored as after a claim: the rows are the account's, the files are not.
    const created = await account.customRequest().expect(201);
    const customRequestId = created.body.id as string;
    await context.db
      .update(customRequests)
      .set({ referenceImages: [inRequest] })
      .where(eq(customRequests.id, customRequestId));
    await context.db.insert(messages).values({
      customRequestId,
      authorId: account.id,
      authorRole: 'customer',
      attachments: [inMessage],
    });
    const order = await account.order(catalog.ring.id, PHONE);
    await context.db
      .update(orderItems)
      .set({ imageUrl: inItem.url })
      .where(eq(orderItems.orderId, order.id));

    await cleanup.cleanup(daysFromNow(31));

    for (const guest of [...uses, unused]) {
      expect(await exists(guest.id)).toBe(false);
    }

    expect(deleteFolder.mock.calls).toEqual([[folder(unused.id)]]);
  });

  it('goes on after a failure and tries again the next night', async () => {
    const failing = newGuest();
    const other = newGuest();
    await failing.profile();
    await other.profile();
    deleteFolder.mockImplementation((name) =>
      name === folder(failing.id)
        ? Promise.reject(new Error('Cloudinary is down'))
        : Promise.resolve(),
    );
    context.supabaseAdmin.deleteUser.mockRejectedValue(new Error('Auth down'));

    expect(await cleanup.cleanup(daysFromNow(31))).toEqual({
      guests: 1,
      users: 0,
    });
    expect(await exists(failing.id)).toBe(true);
    expect(await exists(other.id)).toBe(false);

    deleteFolder.mockResolvedValue();
    context.supabaseAdmin.deleteUser.mockResolvedValue();
    context.supabaseAdmin.anonymousUsers.mockResolvedValue([
      { id: other.id, createdAt: new Date() },
    ]);
    // The second guest and the user whose deletion failed before.
    expect(await cleanup.cleanup(daysFromNow(31))).toEqual({
      guests: 1,
      users: 2,
    });
    expect(
      context.supabaseAdmin.deleteUser.mock.calls.slice(-2).map(([id]) => id),
    ).toEqual([failing.id, other.id]);
  });

  it('removes old anonymous users without any data', async () => {
    const known = newGuest();
    await known.order(catalog.ring.id, PHONE);
    const [old, recent] = [addUser(), addUser()];
    context.supabaseAdmin.anonymousUsers.mockResolvedValue([
      { id: known.id, createdAt: daysFromNow(-90) },
      { id: old.id, createdAt: daysFromNow(-31) },
      { id: recent.id, createdAt: daysFromNow(-29) },
    ]);
    expect(await cleanup.cleanup()).toEqual({ guests: 0, users: 1 });
    expect(context.supabaseAdmin.deleteUser.mock.calls).toEqual([[old.id]]);
  });

  it('removes only its own data without the Supabase secret key', async () => {
    context.supabaseAdmin.isConfigured.mockReturnValue(false);
    const guest = newGuest();
    await guest.profile();
    expect(await cleanup.cleanup(daysFromNow(31))).toEqual({
      guests: 1,
      users: 0,
    });
    expect(context.supabaseAdmin.deleteUser).not.toHaveBeenCalled();
  });
});
