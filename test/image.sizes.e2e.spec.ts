import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import {
  CloudinaryRateLimitError,
  ImageSize,
} from '../src/integrations/cloudinary/cloudinary.service';
import { fillImageSizes } from '../src/integrations/database/database.image.sizes';
import { productImages } from '../src/integrations/database/database.schema';
import { cookieFor, createTestApp, TestContext } from './support/test.app';

interface Image {
  id: string;
  publicId: string;
  width: number | null;
  height: number | null;
}

describe('Image sizes (e2e)', () => {
  let context: TestContext;
  let productId: string;
  const admin = cookieFor('admin');
  const server = () => context.app.getHttpServer();
  const image = (name: string, extra: object = {}) => ({
    publicId: `jewelry/products/${name}`,
    url: `https://res.cloudinary.com/demo-cloud/image/upload/${name}.jpg`,
    ...extra,
  });
  const save = (images: object[]) =>
    request(server())
      .patch(`/api/products/${productId}`)
      .set('Cookie', admin)
      .send({ images });
  const add = (body: object) =>
    request(server())
      .post(`/api/products/${productId}/images`)
      .set('Cookie', admin)
      .send(body);
  const imagesOf = (body: unknown) => (body as { images: Image[] }).images;

  beforeAll(async () => {
    context = await createTestApp();
    const created = await request(server())
      .post('/api/products')
      .set('Cookie', admin)
      .send({
        slug: 'sized-ring',
        name: 'Каблучка',
        type: 'ring',
        basePrice: 100_000,
        status: 'published',
      })
      .expect(201);
    productId = created.body.id as string;
  });

  afterAll(async () => {
    await context.close();
  });

  it('accepts both sizes or neither', async () => {
    const sized = await add(image('a', { width: 1200, height: 1600 })).expect(
      201,
    );
    expect(sized.body).toMatchObject({ width: 1200, height: 1600 });
    const unsized = await add(image('b')).expect(201);
    expect(unsized.body).toMatchObject({ width: null, height: null });

    for (const wrong of [
      { width: 1200 },
      { height: 1600 },
      { width: 0, height: 1600 },
      { width: 1200, height: 20_001 },
      { width: 1.5, height: 2 },
    ]) {
      await add(image('c', wrong)).expect(400);
      await save([image('c', wrong)]).expect(400);
    }
    await add(image('c', { width: 1, height: 20_000 })).expect(201);
  });

  it('keeps the sizes of a photo that is saved without them', async () => {
    const first = await save([
      image('a', { width: 1200, height: 1600 }),
      image('b'),
    ]).expect(200);
    const [a, b] = imagesOf(first.body);
    expect(b).toMatchObject({ width: null, height: null });

    const kept = await save([
      { id: a.id, ...image('a') },
      { id: b.id, ...image('b', { width: 4, height: 5 }) },
    ]).expect(200);
    expect(imagesOf(kept.body)).toMatchObject([
      { id: a.id, width: 1200, height: 1600 },
      { id: b.id, width: 4, height: 5 },
    ]);

    const replaced = await save([
      { id: a.id, ...image('new-picture') },
      { id: b.id, ...image('other-picture', { width: 7, height: 8 }) },
    ]).expect(200);
    expect(imagesOf(replaced.body)).toMatchObject([
      { id: a.id, width: null, height: null },
      { id: b.id, width: 7, height: 8 },
    ]);
  });

  it('returns the sizes in the shop and in the preview', async () => {
    await save([image('a', { width: 1200, height: 1600 }), image('b')]).expect(
      200,
    );
    const expected = [
      { width: 1200, height: 1600 },
      { width: null, height: null },
    ];
    const product = await request(server())
      .get('/api/storefront/products/sized-ring')
      .expect(200);
    expect(imagesOf(product.body)).toMatchObject(expected);
    const preview = await request(server())
      .get(`/api/products/${productId}/preview`)
      .set('Cookie', admin)
      .expect(200);
    expect(imagesOf(preview.body)).toMatchObject(expected);
  });

  describe('filling in older photos', () => {
    const names = Array.from({ length: 101 }, (_, index) => `old-${index}`);
    const wait = jest.fn(() => Promise.resolve());
    const cloudinary = {
      imageSizes: jest.fn<Promise<Map<string, ImageSize>>, [string[]]>(),
    };
    const known = (publicIds: string[]) =>
      Promise.resolve(
        new Map(
          publicIds
            .filter((id) => !id.endsWith('/old-0'))
            .map((id) => [id, { width: 30, height: 40 }]),
        ),
      );
    const unsized = async () =>
      (await context.db.select().from(productImages)).filter(
        (row) => row.width === null,
      );

    beforeEach(async () => {
      wait.mockClear();
      cloudinary.imageSizes.mockReset().mockImplementation(known);
      await context.db.delete(productImages);
      await context.db.insert(productImages).values([
        ...names.map((name) => ({ productId, ...image(name) })),
        // The same photo twice, and one that has its size already.
        { productId, ...image('old-1') },
        { productId, ...image('sized', { width: 1, height: 2 }) },
      ]);
    });

    it('fills in all known photos and can be run again', async () => {
      const missing = ['jewelry/products/old-0'];
      await expect(
        fillImageSizes(context.db, cloudinary, wait),
      ).resolves.toEqual({ filled: 101, missing, failed: [] });
      expect(
        cloudinary.imageSizes.mock.calls.map(([ids]) => ids.length),
      ).toEqual([100, 1]);
      expect(await unsized()).toHaveLength(1);
      const [sized] = await context.db
        .select()
        .from(productImages)
        .where(eq(productImages.publicId, 'jewelry/products/sized'));
      expect(sized).toMatchObject({ width: 1, height: 2 });

      await expect(
        fillImageSizes(context.db, cloudinary, wait),
      ).resolves.toEqual({ filled: 0, missing, failed: [] });
    });

    it('waits for the request limit and then goes on', async () => {
      const resetAt = new Date('2030-01-01T00:00:00Z');
      cloudinary.imageSizes.mockRejectedValueOnce(
        new CloudinaryRateLimitError(resetAt),
      );
      const report = await fillImageSizes(context.db, cloudinary, wait);
      expect(wait.mock.calls).toEqual([[resetAt]]);
      expect(report).toMatchObject({ filled: 101, failed: [] });
    });

    it('goes on after a failed call', async () => {
      cloudinary.imageSizes.mockRejectedValueOnce(new Error(randomUUID()));
      const report = await fillImageSizes(context.db, cloudinary, wait);
      expect(report.failed).toHaveLength(100);
      expect(await unsized()).not.toHaveLength(0);
      expect(wait).not.toHaveBeenCalled();
    });
  });
});
