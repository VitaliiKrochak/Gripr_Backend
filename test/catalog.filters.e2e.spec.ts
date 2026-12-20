import request from 'supertest';
import { cookieFor, createTestApp, TestContext } from './support/test.app';

interface Filters {
  types: string[];
  tags: Array<{ slug: string }>;
  metals: Array<{ code: string }>;
  gemstones: Array<{ code: string }>;
  collections: Array<{ slug: string }>;
  ringSizes: number[];
}

describe('Catalog filters (e2e)', () => {
  let context: TestContext;
  const admin = cookieFor('admin');
  const server = () => context.app.getHttpServer();
  const metals = new Map<string, string>();
  const gemstones = new Map<string, string>();

  async function post<T = { id: string }>(
    url: string,
    body: object,
  ): Promise<T> {
    const response = await request(server())
      .post(url)
      .set('Cookie', admin)
      .send(body);

    if (response.status !== 201) {
      throw new Error(`POST ${url}: ${JSON.stringify(response.body)}`);
    }

    return response.body as T;
  }

  async function filters(store = 'gripr'): Promise<Filters> {
    const response = await request(server())
      .get(`/api/storefront/filters?store=${store}`)
      .expect(200);
    return response.body as Filters;
  }

  async function slugs(query: string): Promise<string[]> {
    const response = await request(server())
      .get(`/api/storefront/products?${query}`)
      .expect(200);
    return (response.body.items as Array<{ slug: string }>)
      .map((item) => item.slug)
      .sort();
  }

  beforeAll(async () => {
    context = await createTestApp();

    for (const [url, map] of [
      ['/api/metals', metals],
      ['/api/gemstones', gemstones],
    ] as const) {
      const response = await request(server())
        .get(url)
        .set('Cookie', admin)
        .expect(200);
      for (const row of response.body as Array<{ id: string; code: string }>) {
        map.set(row.code, row.id);
      }
    }

    const tag = async (slug: string, store = 'gripr') =>
      (await post('/api/tags', { slug, name: slug, group: 'style', store })).id;
    const collection = async (slug: string, status = 'published') =>
      (await post('/api/collections', { slug, name: slug, status })).id;
    const usedTag = await tag('used-tag');
    const draftTag = await tag('draft-tag');
    await tag('unused-tag');
    const labTag = await tag('lab-tag', 'lab');
    const used = await collection('used');
    const draftOnly = await collection('draft-only');
    await collection('empty');
    const hidden = await collection('hidden', 'draft');

    await post('/api/products', {
      slug: 'silver-ring',
      name: 'Каблучка',
      type: 'ring',
      status: 'published',
      basePrice: 100_000,
      collectionId: used,
      tagIds: [usedTag],
      stones: [
        { gemstoneId: gemstones.get('ruby'), quantity: 1, unitPrice: 0 },
      ],
      optionGroups: [
        {
          kind: 'metal',
          isRequired: true,
          values: [
            { metalId: metals.get('silver-925'), isDefault: true },
            { metalId: metals.get('platinum-950'), isAvailable: false },
          ],
        },
        {
          kind: 'stone',
          values: [
            { gemstoneId: gemstones.get('topaz') },
            { gemstoneId: gemstones.get('pearl'), isAvailable: false },
          ],
        },
        {
          kind: 'size',
          isRequired: true,
          values: [
            { sizeValue: 17, isDefault: true },
            { sizeValue: 16.3 },
            { sizeValue: 21, isAvailable: false },
          ],
        },
      ],
    });
    await post('/api/products', {
      slug: 'hidden-collection-ring',
      name: 'Каблучка без колекції',
      type: 'ring',
      status: 'published',
      basePrice: 100_000,
      collectionId: hidden,
      optionGroups: [
        {
          kind: 'size',
          isRequired: true,
          values: [{ sizeValue: 16, isDefault: true }, { sizeValue: 17 }],
        },
      ],
    });
    await post('/api/products', {
      slug: 'bracelet',
      name: 'Браслет',
      type: 'bracelet',
      status: 'published',
      basePrice: 100_000,
      optionGroups: [
        {
          kind: 'size',
          isRequired: true,
          values: [{ sizeValue: 16, isDefault: true }, { sizeValue: 19 }],
        },
      ],
    });
    await post('/api/products', {
      slug: 'draft-ring',
      name: 'Чернетка',
      type: 'ring',
      basePrice: 100_000,
      collectionId: draftOnly,
      tagIds: [draftTag],
      stones: [
        { gemstoneId: gemstones.get('emerald'), quantity: 1, unitPrice: 0 },
      ],
      optionGroups: [
        {
          kind: 'metal',
          values: [{ metalId: metals.get('gold-585-yellow') }],
        },
      ],
    });
    await post('/api/products', {
      slug: 'lab-dragon',
      name: 'Дракон',
      type: 'miniature',
      status: 'published',
      basePrice: 10_000,
      tagIds: [labTag],
    });
  });

  afterAll(async () => {
    await context.close();
  });

  it('offers only values that published products of the store have', async () => {
    const gripr = await filters();

    expect(gripr.tags.map((row) => row.slug)).toEqual(['used-tag']);
    expect(gripr.metals.map((row) => row.code)).toEqual(['silver-925']);
    expect(gripr.metals[0]).not.toHaveProperty('pricingProfile');
    expect(gripr.gemstones.map((row) => row.code).sort()).toEqual([
      'ruby',
      'topaz',
    ]);
    expect(gripr.collections.map((row) => row.slug)).toEqual(['used']);

    expect(await filters('lab')).toMatchObject({
      types: ['miniature'],
      tags: [{ slug: 'lab-tag' }],
      metals: [],
      gemstones: [],
      collections: [],
      ringSizes: [],
    });
  });

  it('finds at least one product for every offered value', async () => {
    const offered = await filters();
    const queries = [
      ...offered.types.map((type) => `type=${type}`),
      ...offered.tags.map((row) => `tags=${row.slug}`),
      ...offered.metals.map((row) => `metals=${row.code}`),
      ...offered.gemstones.map((row) => `gemstones=${row.code}`),
      ...offered.collections.map((row) => `collection=${row.slug}`),
      ...offered.ringSizes.map((size) => `ringSizes=${size}`),
    ];
    expect(queries).toHaveLength(10);

    for (const query of queries) {
      expect(await slugs(query)).not.toEqual([]);
    }
  });

  it('finds fixed stones and skips unavailable values', async () => {
    expect(await slugs('gemstones=ruby')).toEqual(['silver-ring']);
    expect(await slugs('gemstones=topaz')).toEqual(['silver-ring']);
    expect(await slugs('gemstones=pearl')).toEqual([]);
    expect(await slugs('metals=platinum-950')).toEqual([]);
  });

  it('filters rings by size', async () => {
    const both = ['hidden-collection-ring', 'silver-ring'];

    expect((await filters()).ringSizes).toEqual([16, 16.3, 17]);
    expect(await slugs('ringSizes=16')).toEqual(['hidden-collection-ring']);
    expect(await slugs('ringSizes=16.3')).toEqual(['silver-ring']);
    expect(await slugs('ringSizes=17')).toEqual(both);
    expect(await slugs('ringSizes=16,16.3')).toEqual(both);
    expect(await slugs('ringSizes=16&ringSizes=16.3')).toEqual(both);
    expect(await slugs('ringSizes=17&metals=silver-925')).toEqual([
      'silver-ring',
    ]);
    expect(await slugs('ringSizes=19')).toEqual([]);
    expect(await slugs('ringSizes=21')).toEqual([]);
    expect(await slugs('ringSizes=16&type=bracelet')).toEqual([]);
    expect(await slugs('ringSizes=16&store=lab')).toEqual([]);
  });

  it('rejects wrong ring sizes', async () => {
    const many = Array.from({ length: 21 }, (_, index) => index + 1).join();

    for (const value of ['abc', '16,x', many]) {
      await request(server())
        .get(`/api/storefront/products?ringSizes=${value}`)
        .expect(400);
    }
  });

  it('hides a deactivated metal from the filters', async () => {
    const id = metals.get('silver-925');
    const setActive = (isActive: boolean) =>
      request(server())
        .patch(`/api/metals/${id}`)
        .set('Cookie', admin)
        .send({ isActive })
        .expect(200);

    await setActive(false);
    expect((await filters()).metals).toEqual([]);
    await setActive(true);
  });

  it('keeps every active value in the reference data', async () => {
    const reference = await request(server())
      .get('/api/storefront/reference')
      .expect(200);

    expect(reference.body.metals).toHaveLength(metals.size);
    expect(reference.body.gemstones).toHaveLength(gemstones.size);
  });
});
