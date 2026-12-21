import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import {
  customRequests,
  orderItems,
} from '../src/integrations/database/database.schema';
import type { JewelrySpecification } from '../src/integrations/database/database.schema';
import { PrintFilesService } from '../src/modules/prints/print.files.service';
import { binaryStl, cube } from './support/mesh.fixtures';
import { DELIVERY } from './support/order.fixtures';
import {
  cookieFor,
  createTestApp,
  TestContext,
  USERS,
} from './support/test.app';

const FOLDER = `jewelry/custom-requests/${USERS.customer.id}`;

const image = (name: string, extra: object = {}, folder = FOLDER) => ({
  publicId: `${folder}/${name}`,
  url: `https://res.cloudinary.com/demo-cloud/image/upload/v1/${folder}/${name}.jpg`,
  ...extra,
});

const specification = (...stones: object[]) => ({
  productType: 'ring',
  metalMode: 'recommend',
  stoneMode: 'specified',
  stones: stones.map((stone) => ({ name: 'Сапфір', quantity: 1, ...stone })),
});

describe('Custom request details (e2e)', () => {
  let context: TestContext;
  const customer = cookieFor('customer');
  const admin = cookieFor('admin');
  const server = () => context.app.getHttpServer();
  const create = (body: object) =>
    request(server())
      .post('/api/customers/me/custom-requests')
      .set('Cookie', customer)
      .send({
        productType: 'ring',
        description: 'Каблучка з сапфіром у вінтажному стилі',
        ...body,
      });
  const propose = (id: string, body: object) =>
    request(server())
      .post(`/api/custom-requests/${id}/proposals`)
      .set('Cookie', admin)
      .send({
        title: 'Каблучка з сапфіром',
        requiresModel: false,
        productPrice: 1_000_000,
        productionPrepayment: 0,
        productionDaysMin: 10,
        productionDaysMax: 14,
        ...body,
      });
  const accept = (id: string) =>
    request(server())
      .post(`/api/customers/me/custom-requests/${id}/accept`)
      .set('Cookie', customer)
      .send({ contactName: 'Олена', delivery: DELIVERY })
      .expect(200);

  beforeAll(async () => {
    context = await createTestApp();
  });

  afterAll(async () => {
    await context.close();
  });

  it('saves what each image shows and picks the cover', async () => {
    const created = await create({
      referenceImages: [
        image('stone', { topic: 'stone', alt: 'Колір каменю' }),
        image('finish', { topic: 'finish' }),
        image('other', { topic: 'other' }),
        image('untitled', { alt: 'Форма' }),
        image('piece', { topic: 'piece' }),
      ],
    }).expect(201);
    expect(created.body).toMatchObject({
      referenceImages: [
        { topic: 'stone', alt: 'Колір каменю' },
        { topic: 'finish' },
        { topic: 'other' },
        { topic: 'piece', alt: 'Форма' },
        { topic: 'piece' },
      ],
      coverImage: { url: image('untitled').url, alt: 'Форма' },
    });
    const listed = await request(server())
      .get('/api/customers/me/custom-requests')
      .set('Cookie', customer)
      .expect(200);
    expect(listed.body.items[0].coverImage).toEqual(created.body.coverImage);

    const details = await create({
      referenceImages: [image('stone', { topic: 'stone' })],
    }).expect(201);
    expect(details.body.coverImage).toEqual({
      url: image('stone').url,
      alt: null,
    });
    const none = await create({}).expect(201);
    expect(none.body).toMatchObject({ referenceImages: [], coverImage: null });
  });

  it('checks topics, the number of images, and their owner', async () => {
    const images = (length: number) =>
      Array.from({ length }, (_, index) => image(`many-${index}`));
    await create({ referenceImages: images(20) }).expect(201);
    await create({ referenceImages: images(21) }).expect(400);
    await create({
      referenceImages: [image('a', { topic: 'metal' })],
    }).expect(400);
    await create({
      referenceImages: [
        image(
          'a',
          { topic: 'piece' },
          `jewelry/custom-requests/${USERS.otherCustomer.id}`,
        ),
      ],
    }).expect(400);
  });

  it('takes topics in Gripr Lab requests', async () => {
    const created = await create({
      store: 'lab',
      productType: 'miniature',
      labSpecification: { deliverable: 'file' },
      referenceImages: [image('pose', { topic: 'other' })],
    }).expect(201);
    expect(created.body).toMatchObject({
      referenceImages: [{ topic: 'other' }],
      coverImage: { url: image('pose').url },
    });
  });

  it('keeps the stone cut from the request to the order', async () => {
    await create({ specification: specification({ cut: 'star' }) }).expect(400);
    const created = await create({
      specification: specification({ cut: 'oval' }, {}),
      referenceImages: [
        image('stone', { topic: 'stone' }),
        image('piece', { topic: 'piece' }),
      ],
    }).expect(201);
    const id = created.body.id as string;
    expect(created.body.specification.stones).toMatchObject([
      { cut: 'oval' },
      { cut: null },
    ]);

    await propose(id, {
      specification: specification({ cut: 'star' }),
    }).expect(400);
    const proposed = await propose(id, {
      specification: specification({ cut: 'pear' }, {}),
    }).expect(200);
    expect(proposed.body).toMatchObject({
      specification: { stones: [{ cut: 'oval' }, { cut: null }] },
      proposal: { specification: { stones: [{ cut: 'pear' }, { cut: null }] } },
    });

    const accepted = await accept(id);
    for (const [url, cookie] of [
      [`/api/orders/${accepted.body.orderId}`, admin],
      [`/api/customers/me/orders/${accepted.body.orderId}`, customer],
    ]) {
      const order = await request(server())
        .get(url)
        .set('Cookie', cookie)
        .expect(200);
      expect(order.body.items).toMatchObject([
        {
          imageUrl: image('piece').url,
          specification: { stones: [{ cut: 'pear' }, { cut: null }] },
        },
      ]);
    }
  });

  describe('model files and metal', () => {
    const DAY = 86_400_000;

    async function upload(name: string, cookie = customer, complete = true) {
      const created = await request(server())
        .post('/api/customers/me/print-files')
        .set('Cookie', cookie)
        .send({ fileName: name, sizeBytes: 684 })
        .expect(201);
      const { file, storagePath } = created.body as {
        file: { id: string };
        storagePath: string;
      };

      if (complete) {
        context.storage.put(storagePath, binaryStl(cube(300)));
        await request(server())
          .post(`/api/customers/me/print-files/${file.id}/complete`)
          .set('Cookie', cookie)
          .expect(200);
      }

      return { id: file.id, storagePath };
    }

    it('takes the model files of the customer', async () => {
      const [ring, stone] = [await upload('ring.stl'), await upload('b.stl')];
      const foreign = await upload('c.stl', cookieFor('otherCustomer'));
      const unfinished = await upload('d.stl', customer, false);

      for (const modelFileIds of [
        [foreign.id],
        [unfinished.id],
        [ring.id, ring.id],
        ['not-an-id'],
        Array.from({ length: 6 }, () => randomUUID()),
      ]) {
        await create({ modelFileIds }).expect(400);
      }
      await create({
        store: 'lab',
        productType: 'miniature',
        labSpecification: { deliverable: 'file' },
        modelFileIds: [ring.id],
      }).expect(400);

      const created = await create({
        modelFileIds: [stone.id, ring.id],
      }).expect(201);
      expect(created.body.modelFiles).toEqual([
        { id: stone.id, name: 'b.stl' },
        { id: ring.id, name: 'ring.stl' },
      ]);

      const id = created.body.id as string;
      const staff = async () =>
        (
          await request(server())
            .get(`/api/custom-requests/${id}`)
            .set('Cookie', admin)
            .expect(200)
        ).body as {
          modelFiles: Array<{ status: string; warnings: string[] }>;
        };
      let seen = await staff();

      for (
        let attempt = 0;
        attempt < 100 &&
        seen.modelFiles.some((file) => file.status === 'analyzing');
        attempt += 1
      ) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        seen = await staff();
      }

      // The build volume of the Lab printer does not matter for jewelry.
      expect(seen.modelFiles).toMatchObject([
        { id: stone.id, status: 'analyzed', warnings: [] },
        { id: ring.id, sizeMm: { x: 300, y: 300, z: 300 } },
      ]);

      // An open request keeps its files; a closed one frees them later.
      await request(server())
        .delete(`/api/customers/me/print-files/${ring.id}`)
        .set('Cookie', customer)
        .expect(409);
      const files = context.app.get(PrintFilesService);
      await files.cleanup(new Date(Date.now() + 60 * DAY));
      expect(context.storage.objects.has(ring.storagePath)).toBe(true);

      await request(server())
        .post(`/api/customers/me/custom-requests/${id}/decline`)
        .set('Cookie', customer)
        .expect((response) => expect(response.status).toBeLessThan(300));
      await files.cleanup(new Date(Date.now() + 29 * DAY));
      expect(context.storage.objects.has(ring.storagePath)).toBe(true);
      await files.cleanup(new Date(Date.now() + 31 * DAY));
      expect(context.storage.objects.has(ring.storagePath)).toBe(false);
      expect((await staff()).modelFiles).toMatchObject([
        { name: 'b.stl', status: null },
        { name: 'ring.stl', status: null },
      ]);
    });

    it('takes the metal the customer has', async () => {
      const gold = { family: 'gold', fineness: 585, weightGrams: 4.2 };

      for (const metalOffer of [
        { use: 'sell', items: [gold] },
        { use: 'payment', items: [] },
        { use: 'payment', items: [{ ...gold, family: 'wood' }] },
      ]) {
        await create({ metalOffer }).expect(400);
      }
      await create({
        store: 'lab',
        productType: 'miniature',
        labSpecification: { deliverable: 'file' },
        metalOffer: { use: 'payment', items: [gold] },
      }).expect(400);

      const created = await create({
        metalOffer: {
          use: 'payment',
          items: [
            { ...gold, description: '  Дві старі каблучки ' },
            { family: 'other' },
          ],
        },
      }).expect(201);
      expect(created.body.metalOffer).toEqual({
        use: 'payment',
        items: [
          { ...gold, description: 'Дві старі каблучки' },
          {
            family: 'other',
            fineness: null,
            weightGrams: null,
            description: null,
          },
        ],
      });
      expect((await create({}).expect(201)).body).toMatchObject({
        metalOffer: null,
        modelFiles: [],
      });
    });
  });

  it('completes requests and orders saved before topics and cuts', async () => {
    const created = await create({}).expect(201);
    const id = created.body.id as string;
    const old = specification({ sizeMm: 5 }) as unknown as JewelrySpecification;
    await context.db
      .update(customRequests)
      .set({ specification: old, referenceImages: [image('old')] })
      .where(eq(customRequests.id, id));
    await propose(id, { specification: specification({}) }).expect(200);

    const accepted = await accept(id);
    expect(accepted.body).toMatchObject({
      referenceImages: [{ topic: 'piece' }],
      specification: { stones: [{ cut: null, sizeMm: 5 }] },
    });
    const orderId = accepted.body.orderId as string;
    await context.db
      .update(orderItems)
      .set({ specification: old })
      .where(eq(orderItems.orderId, orderId));
    const order = await request(server())
      .get(`/api/customers/me/orders/${orderId}`)
      .set('Cookie', customer)
      .expect(200);
    expect(order.body.items[0].specification.stones[0].cut).toBeNull();
  });

  describe('proposal images', () => {
    const other = cookieFor('otherCustomer');
    const drawing = (name: string) => image(name, {}, 'jewelry/proposals');
    const gripr = () => ({ specification: specification({}) });
    const lab = {
      labSpecification: { deliverable: 'file' },
      requiresModel: true,
      modelPrice: 100_000,
      productPrice: 0,
    };
    const labRequest = () =>
      create({
        store: 'lab',
        productType: 'miniature',
        labSpecification: { deliverable: 'file' },
      });
    const idOf = (response: { body: unknown }) =>
      (response.body as { id: string }).id;
    const orderImages = async (id: string) => {
      const { orderId } = (await accept(id)).body as { orderId: string };
      const order = await request(server())
        .get(`/api/customers/me/orders/${orderId}`)
        .set('Cookie', customer)
        .expect(200);
      return (order.body.items as Array<{ imageUrl: string | null }>).map(
        (item) => item.imageUrl,
      );
    };

    it('signs uploads into the proposals folder', async () => {
      const signed = await request(server())
        .post('/api/media/upload-signature')
        .set('Cookie', admin)
        .send({ folder: 'proposals' })
        .expect(200);
      expect(signed.body.folder).toBe('jewelry/proposals');
    });

    it('keeps the images of each version and shows them to the customer', async () => {
      const id = idOf(await create({}).expect(201));
      const images = [{ ...drawing('a'), alt: 'Ескіз' }, drawing('b')];
      const first = await propose(id, { ...gripr(), images }).expect(200);
      expect(first.body.proposal.images).toEqual(images);
      const second = await propose(id, gripr()).expect(200);
      expect(second.body.proposals).toMatchObject([
        { version: 2, images: [] },
        { version: 1, images },
      ]);

      const seen = await request(server())
        .get(`/api/customers/me/custom-requests/${id}`)
        .set('Cookie', customer)
        .expect(200);
      expect(seen.body.proposals[1].images).toEqual(images);
      await request(server())
        .get(`/api/customers/me/custom-requests/${id}`)
        .set('Cookie', other)
        .expect(404);
    });

    it('accepts only proposal uploads and images of this request', async () => {
      const own = image('own', { topic: 'stone' });
      const foreign = image('foreign');
      const id = idOf(await create({ referenceImages: [own] }).expect(201));
      await create({ referenceImages: [foreign] }).expect(201);
      const drawings = (length: number) =>
        Array.from({ length }, (_, index) => drawing(String(index)));

      for (const images of [
        [foreign],
        [image('a', {}, 'jewelry/products')],
        [{ ...image('own'), url: 'https://example.com/own.jpg' }],
        drawings(6),
      ]) {
        await propose(id, { ...gripr(), images }).expect(400);
      }

      await propose(id, { ...gripr(), images: drawings(5) }).expect(200);
      const added = await propose(id, {
        ...gripr(),
        images: [image('own')],
      }).expect(200);
      expect(added.body.proposal.images).toEqual([image('own')]);
    });

    it('shows the request cover on the order, else the proposal', async () => {
      const images = [drawing('a'), drawing('b')];
      const withCover = idOf(
        await create({ referenceImages: [image('cover')] }).expect(201),
      );
      await propose(withCover, { ...gripr(), images }).expect(200);
      expect(await orderImages(withCover)).toEqual([image('cover').url]);

      const without = idOf(await create({}).expect(201));
      await propose(without, { ...gripr(), images }).expect(200);
      expect(await orderImages(without)).toEqual([drawing('a').url]);

      const nothing = idOf(await create({}).expect(201));
      await propose(nothing, gripr()).expect(200);
      expect(await orderImages(nothing)).toEqual([null]);
    });

    it('works for Gripr Lab proposals', async () => {
      const id = idOf(await labRequest().expect(201));
      const proposed = await propose(id, {
        ...lab,
        images: [drawing('lab')],
      }).expect(200);
      expect(proposed.body.proposal.images).toEqual([drawing('lab')]);
      expect(await orderImages(id)).toEqual([drawing('lab').url]);

      const plain = idOf(await labRequest().expect(201));
      const bare = await propose(plain, lab).expect(200);
      expect(bare.body.proposal.images).toEqual([]);
    });
  });
});
