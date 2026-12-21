import request from 'supertest';
import { NbuService } from '../src/integrations/nbu/nbu.service';
import { cookieFor, createTestApp, TestContext } from './support/test.app';

const TROY_OUNCE_GRAMS = 31.1034768;
/** Gold rate of the pricing sheet example, UAH per troy ounce. */
const SHEET_XAU = (578906.7136 / 100) * TROY_OUNCE_GRAMS;

interface PricingMetal {
  id: string;
  code: string;
  pricePerGram: number | null;
  marginPerGram: number;
  densityGPerCm3: number | null;
  profile: Record<string, unknown>;
  profileIsDefault: boolean;
  suggestedPricePerGram: number;
}

const productPricing = {
  mode: 'auto',
  laborType: 'basic',
  laborHours: 4,
  jeweler: 'owner',
  setter: 'owner',
  urgency: 0,
  extraProfit: 0,
  services: [],
  fittings: [],
  // The fixed metal margin of the pricing sheet.
  overrides: { marginPerGram: 150_000 },
};

describe('Pricing calculator (e2e)', () => {
  let context: TestContext;
  const admin = cookieFor('admin');
  const customer = cookieFor('customer');
  const nbu = {
    exchangeRates: jest.fn(() =>
      Promise.resolve([
        { code: 'USD', rate: 41.5, date: '2026-11-04' },
        { code: 'XAU', rate: 170_000, date: '2026-11-04' },
        { code: 'XAG', rate: 2_000, date: '2026-11-04' },
      ]),
    ),
  };

  beforeAll(async () => {
    context = await createTestApp([[NbuService, nbu]]);
  });

  afterAll(async () => {
    await context.close();
  });

  const server = () => context.app.getHttpServer();
  const metals = async () =>
    (
      await request(server())
        .get('/api/pricing/metals')
        .set('Cookie', admin)
        .expect(200)
    ).body as PricingMetal[];

  it('is available to staff only', async () => {
    await request(server()).get('/api/pricing/settings').expect(401);
    await request(server())
      .get('/api/pricing/settings')
      .set('Cookie', customer)
      .expect(403);
    await request(server())
      .post('/api/pricing/calculate')
      .set('Cookie', customer)
      .send({})
      .expect(403);
  });

  it('stores settings over the sheet defaults', async () => {
    const current = await request(server())
      .get('/api/pricing/settings')
      .set('Cookie', admin)
      .expect(200);
    expect(current.body).toMatchObject({
      taxRate: 0.06,
      paymentFeeRate: 0.03,
      roundingStep: 10_000,
      defaultScenario: 'recommended',
    });

    await request(server())
      .put('/api/pricing/settings')
      .set('Cookie', admin)
      .send({ ...current.body, taxRate: 2 })
      .expect(400);

    for (const stoneTiers of [
      [],
      [{ upTo: 5_000, multiplier: 2 }],
      [
        { upTo: 5_000, multiplier: 5 },
        { upTo: 4_000, multiplier: 3 },
        { upTo: null, multiplier: 2 },
      ],
      [{ upTo: null, multiplier: 0.5 }],
    ]) {
      await request(server())
        .put('/api/pricing/settings')
        .set('Cookie', admin)
        .send({ ...current.body, stoneTiers })
        .expect(400);
    }

    const saved = await request(server())
      .put('/api/pricing/settings')
      .set('Cookie', admin)
      .send({
        ...current.body,
        minProfit: 120_000,
        stoneMinMultiplier: 2.5,
        metalTiers: [{ upTo: null, multiplier: 1.4 }],
      })
      .expect(200);
    expect(saved.body).toMatchObject({
      minProfit: 120_000,
      stoneMinMultiplier: 2.5,
      metalTiers: [{ upTo: null, multiplier: 1.4 }],
    });

    await request(server())
      .put('/api/pricing/settings')
      .set('Cookie', admin)
      .send(current.body)
      .expect(200);
  });

  it('refreshes NBU rates and lets staff override them', async () => {
    const refreshed = await request(server())
      .post('/api/pricing/market-rates/refresh')
      .set('Cookie', admin)
      .expect(200);
    expect(refreshed.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'XAU',
          marketRate: 170_000,
          effectiveRate: 170_000,
          source: 'nbu',
          rateDate: '2026-11-04',
        }),
        expect.objectContaining({ code: 'XPT', effectiveRate: null }),
      ]),
    );

    await request(server())
      .put('/api/pricing/market-rates/EUR')
      .set('Cookie', admin)
      .send({ manualRate: 1 })
      .expect(400);
    const manual = await request(server())
      .put('/api/pricing/market-rates/XAU')
      .set('Cookie', admin)
      .send({ manualRate: SHEET_XAU })
      .expect(200);
    const gold = manual.body.find(
      (rate: { code: string }) => rate.code === 'XAU',
    );
    expect(gold).toMatchObject({ marketRate: 170_000, manualRate: SHEET_XAU });
    expect(gold.purePricePerGram).toBeCloseTo(578906.7136, 3);
  });

  it('reproduces the pricing sheet example', async () => {
    const gold = (await metals()).find((m) => m.code === 'gold-585-yellow')!;
    const result = await request(server())
      .post('/api/pricing/calculate')
      .set('Cookie', admin)
      .send({
        metalId: gold.id,
        weightGrams: 5,
        laborType: 'basic',
        laborHours: 4,
        jeweler: 'owner',
        setter: 'owner',
        urgency: 0,
        discount: 0,
        extraProfit: 0,
        services: [],
        stones: [],
        fittings: [],
        overrides: { marginPerGram: 150_000 },
        model: {
          hours: 12,
          designer: 'owner',
          freeRevisions: 2,
          usedRevisions: 0,
          discount: 0,
        },
      })
      .expect(200);

    expect(result.body.item.finalPrice).toBe(3_840_000);
    expect(result.body.model.finalPrice).toBe(1_130_000);
    expect(result.body.item.parts[0]).toMatchObject({
      key: 'metal',
      profit: 750_000,
    });
    expect(result.body.item.steps[0]).toMatchObject({ key: 'purePrice' });
    expect(result.body.model.steps[0]).toMatchObject({ key: 'modelPay' });
    expect(result.body.project.totalPrice).toBe(4_970_000);
    expect(
      result.body.project.payments.map((p: { amount: number }) => p.amount),
    ).toEqual([565_000, 565_000, 1_920_000, 1_920_000]);
  });

  describe('model volume and payment with metal', () => {
    const calculation = {
      laborType: 'basic',
      laborHours: 4,
      jeweler: 'owner',
      setter: 'owner',
      urgency: 0,
      discount: 0,
      extraProfit: 0,
      services: [],
      stones: [],
      fittings: [],
      overrides: {},
    };
    const calculate = (body: object) =>
      request(server())
        .post('/api/pricing/calculate')
        .set('Cookie', admin)
        .send({ ...calculation, ...body });

    it('calculates the metal a model needs', async () => {
      const gold = (await metals()).find((m) => m.code === 'gold-585-yellow')!;
      expect(gold.densityGPerCm3).toBeCloseTo(13.51, 2);

      const fromModel = await calculate({
        metalId: gold.id,
        modelVolumeCm3: 0.3,
      }).expect(200);
      expect(fromModel.body.volumeWeight).toMatchObject({
        volumeCm3: 0.3,
        densityIsDefault: true,
      });
      expect(fromModel.body.volumeWeight.weightGrams).toBeCloseTo(4.054, 3);
      expect(fromModel.body.item.purchaseWeightGrams).toBeCloseTo(4.505, 3);
      expect(
        fromModel.body.item.steps.map((step: { key: string }) => step.key),
      ).toContain('volumeWeight');

      // An entered weight wins, and the model stays for comparison.
      const entered = await calculate({
        metalId: gold.id,
        modelVolumeCm3: 0.3,
        weightGrams: 9,
      }).expect(200);
      expect(entered.body.item.purchaseWeightGrams).toBeCloseTo(10, 6);
      expect(entered.body.volumeWeight.weightGrams).toBeCloseTo(4.054, 3);

      await calculate({ metalId: gold.id }).expect(400);
      await calculate({ modelVolumeCm3: 0.3 }).expect(400);
      await calculate({ metalId: gold.id, modelVolumeCm3: 0 }).expect(400);
    });

    it('uses the density saved for the metal', async () => {
      const gold = (await metals()).find((m) => m.code === 'gold-585-yellow')!;
      const saved = await request(server())
        .put(`/api/pricing/metals/${gold.id}/profile`)
        .set('Cookie', admin)
        .send({ ...gold.profile, densityGPerCm3: 13 })
        .expect(200);
      expect(saved.body.densityGPerCm3).toBe(13);

      const result = await calculate({
        metalId: gold.id,
        modelVolumeCm3: 1,
      }).expect(200);
      expect(result.body.volumeWeight).toMatchObject({
        densityIsDefault: false,
        weightGrams: 13,
      });
      await request(server())
        .delete(`/api/pricing/metals/${gold.id}/profile`)
        .set('Cookie', admin)
        .expect(200);
    });

    it('takes the metal off what is left to pay, not off the price', async () => {
      const gold = (await metals()).find((m) => m.code === 'gold-585-yellow')!;
      const body = { metalId: gold.id, weightGrams: 5 };
      const plain = (await calculate(body).expect(200)).body;
      expect(plain).toMatchObject({ metalPayment: null, volumeWeight: null });

      const rows = [{ family: 'gold', fineness: 583, weightGrams: 2 }];
      const paid = (
        await calculate({ ...body, metalPayments: rows }).expect(200)
      ).body;
      // 2 g × 0.583 × 5,789.07 UAH × 0.9
      const value = 607_505;
      expect(paid.item).toEqual(plain.item);
      expect(paid.project).toEqual(plain.project);
      expect(paid.metalPayment).toMatchObject({
        total: value,
        applied: value,
        remaining: plain.project.totalPrice - value,
        excess: 0,
        deduction: 0.1,
      });

      const valued = await request(server())
        .post('/api/pricing/metal-value')
        .set('Cookie', admin)
        .send({ rows })
        .expect(200);
      expect(valued.body.total).toBe(value);
      await request(server())
        .post('/api/pricing/metal-value')
        .set('Cookie', customer)
        .send({ rows })
        .expect(403);
      await request(server())
        .post('/api/pricing/metal-value')
        .set('Cookie', admin)
        .send({ rows: [{ ...rows[0], fineness: 1001 }] })
        .expect(400);
    });
  });

  it('syncs the metal price per gram when enabled', async () => {
    const gold = (await metals()).find((m) => m.code === 'gold-585-yellow')!;
    expect(gold.profileIsDefault).toBe(true);
    expect(gold.suggestedPricePerGram).toBeGreaterThan(0);

    const updated = await request(server())
      .put(`/api/pricing/metals/${gold.id}/profile`)
      .set('Cookie', admin)
      .send({ ...gold.profile, autoPricePerGram: true })
      .expect(200);
    expect(updated.body).toMatchObject({
      profileIsDefault: false,
      pricePerGram: gold.suggestedPricePerGram,
    });

    const reset = await request(server())
      .delete(`/api/pricing/metals/${gold.id}/profile`)
      .set('Cookie', admin)
      .expect(200);
    expect(reset.body.profileIsDefault).toBe(true);
  });

  it('keeps a fixed margin per gram of a metal and returns to sliding', async () => {
    const gold = (await metals()).find((m) => m.code === 'gold-585-yellow')!;
    expect(gold.profile.marginPerGram).toBeNull();
    expect(gold.marginPerGram).toBeGreaterThan(0);

    const save = (marginPerGram: number | null) =>
      request(server())
        .put(`/api/pricing/metals/${gold.id}/profile`)
        .set('Cookie', admin)
        .send({ ...gold.profile, marginPerGram })
        .expect(200);

    expect((await save(90_000)).body.marginPerGram).toBe(90_000);
    expect((await save(null)).body).toMatchObject({
      profileIsDefault: false,
      marginPerGram: gold.marginPerGram,
    });
    await request(server())
      .delete(`/api/pricing/metals/${gold.id}/profile`)
      .set('Cookie', admin)
      .expect(200);
  });

  it('applies automatic prices to products on save', async () => {
    const all = await metals();
    const gold = all.find((m) => m.code === 'gold-585-yellow')!;
    const silver = all.find((m) => m.code === 'silver-925')!;
    const gemstones = await request(server())
      .get('/api/gemstones')
      .set('Cookie', admin)
      .expect(200);
    const [diamond, zirconia] = gemstones.body as Array<{ id: string }>;
    const optionGroups = [
      {
        kind: 'metal',
        isRequired: true,
        values: [{ metalId: gold.id, isDefault: true }, { metalId: silver.id }],
      },
      {
        kind: 'stone',
        isRequired: false,
        values: [
          {
            gemstoneId: diamond.id,
            stoneSizeMm: 3,
            stoneQuantity: 2,
            purchasePrice: 400_000,
            stoneMultiplier: 2.5,
            settingType: 'prong',
          },
          { gemstoneId: zirconia.id, priceDelta: 5_000 },
        ],
      },
    ];

    const preview = await request(server())
      .post('/api/pricing/product-preview')
      .set('Cookie', admin)
      .send({
        pricing: productPricing,
        weightGrams: 5,
        stones: [],
        optionGroups,
      })
      .expect(200);
    expect(preview.body.variants[0]).toMatchObject({
      isDefault: true,
      totalPrice: 3_840_000,
    });
    expect(preview.body.warnings).toEqual([]);
    expect(preview.body.optionPrices).toEqual([
      {
        groupIndex: 1,
        valueIndex: 0,
        priceDelta: expect.any(Number),
        stone: expect.objectContaining({
          cost: 800_000,
          price: 2_000_000,
          manual: true,
          belowMinimum: false,
        }),
      },
    ]);
    expect(preview.body.optionPrices[0].priceDelta).toBeGreaterThan(800_000);

    const created = await request(server())
      .post('/api/products')
      .set('Cookie', admin)
      .send({
        slug: 'auto-ring',
        name: 'Каблучка з автоціною',
        type: 'ring',
        status: 'published',
        basePrice: 0,
        weightGrams: 5,
        pricing: productPricing,
        stones: [
          {
            gemstoneId: diamond.id,
            quantity: 1,
            unitPrice: 0,
            purchasePrice: 0,
            stoneMultiplier: 1.5,
          },
        ],
        optionGroups,
      })
      .expect(201);
    expect(created.body.stones[0].stoneMultiplier).toBe(1.5);
    expect(created.body).toMatchObject({
      basePrice: preview.body.basePrice,
      priceFrom: 3_840_000,
      pricing: { mode: 'auto', laborHours: 4 },
    });

    const stoneValues = created.body.optionGroups[1].values;
    expect(stoneValues[0].stoneMultiplier).toBe(2.5);
    expect(stoneValues[0].priceDelta).toBe(
      preview.body.optionPrices[0].priceDelta,
    );
    expect(stoneValues[1].priceDelta).toBe(5_000);

    const silverValue = created.body.optionGroups[0].values[1];
    const silverQuote = await request(server())
      .post('/api/storefront/products/auto-ring/quote')
      .send({ optionValueIds: [silverValue.id] })
      .expect(200);
    expect(silverQuote.body.unitPrice).toBe(
      preview.body.variants[1].totalPrice,
    );

    const manual = await request(server())
      .patch(`/api/products/${created.body.id}`)
      .set('Cookie', admin)
      .send({
        basePrice: 100_000,
        pricing: { ...productPricing, mode: 'manual' },
      })
      .expect(200);
    expect(manual.body.basePrice).toBe(100_000);
  });

  it('keeps workshop tariffs out of storefront responses', async () => {
    const responses = await Promise.all([
      request(server()).get('/api/storefront/reference').expect(200),
      request(server()).get('/api/storefront/products/auto-ring').expect(200),
      request(server()).get('/api/storefront/products?q=автоціною').expect(200),
    ]);

    for (const response of responses) {
      const body = JSON.stringify(response.body);
      expect(body).not.toContain('pricingProfile');
      expect(body).not.toContain('purchasePrice');
      expect(body).not.toContain('laborHours');
      expect(body).not.toContain('stoneMultiplier');
      expect(body).not.toContain('Tiers');
      expect(body).not.toContain('steps');
    }
  });
});
