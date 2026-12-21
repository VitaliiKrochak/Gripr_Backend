import type { ProductPricing } from '../../integrations/database/database.schema';
import { configureProduct } from '../catalog/product.configuration';
import type { ConfigurableProduct } from '../catalog/product.configuration';
import { marginalPricePerGram } from './pricing.engine';
import type { MetalQuote } from './pricing.engine';
import { planProductPrices } from './product.price.plan';
import type {
  PlanGroup,
  PlanMetal,
  PlanStone,
  ProductPlanInput,
  ProductPricePlan,
} from './product.price.plan';
import {
  DEFAULT_PRICING_SETTINGS,
  defaultMetalProfile,
} from './pricing.settings';

const settings = DEFAULT_PRICING_SETTINGS;

const pricing: ProductPricing = {
  mode: 'auto',
  metalId: null,
  laborType: 'basic',
  laborHours: 4,
  jeweler: 'owner',
  setter: 'owner',
  scenario: null,
  urgency: 0,
  extraProfit: 0,
  delivery: null,
  packaging: null,
  consumables: null,
  services: [],
  fittings: [],
  overrides: {
    alloyPricePerGram: null,
    marginPerGram: null,
    lossRate: null,
    metalBuffer: null,
    externalMarkup: null,
    overhead: null,
    risk: null,
    roundingStep: null,
    minProfit: null,
  },
};

function metal(
  id: string,
  family: MetalQuote['family'],
  fineness: number,
  purePricePerGram: number,
  pricePerGram?: number | null,
): PlanMetal {
  const quote: MetalQuote = {
    family,
    fineness,
    purePricePerGram,
    profile: {
      ...defaultMetalProfile(family, fineness),
      // The fixed margins of the pricing sheet.
      marginPerGram: family === 'gold' ? 150_000 : 35_000,
    },
  };
  return {
    id,
    name: id,
    quote,
    pricePerGram:
      pricePerGram === undefined
        ? marginalPricePerGram(quote, settings)
        : pricePerGram,
  };
}

const gold = metal('gold-585', 'gold', 585, 578906.7136);
const silver = metal('silver-925', 'silver', 925, 7000);

function metalGroup(...ids: string[]): PlanGroup {
  return {
    kind: 'metal',
    isRequired: true,
    values: ids.map((metalId, index) => ({
      metalId,
      weightDeltaGrams: 0,
      priceDelta: 0,
      isDefault: index === 0,
      isAvailable: true,
    })),
  };
}

function plan(overrides: Partial<ProductPlanInput>): ProductPricePlan {
  return planProductPrices(
    {
      pricing,
      weightGrams: 5,
      stones: [],
      optionGroups: [metalGroup('gold-585', 'silver-925')],
      metals: new Map([gold, silver].map((m) => [m.id, m])),
      usdRate: settings.usdRate,
      ...overrides,
    },
    settings,
  );
}

/** Storefront quote of the planned product with the given metal value. */
function quote(
  input: Partial<ProductPlanInput>,
  result: ProductPricePlan,
  valueIndex = 0,
): number {
  const groups = input.optionGroups ?? [metalGroup('gold-585', 'silver-925')];
  const metals = new Map([gold, silver].map((m) => [m.id, m]));
  const product: ConfigurableProduct = {
    basePrice: result.basePrice,
    productionDaysMin: 0,
    productionDaysMax: 0,
    weightGrams: input.weightGrams === undefined ? 5 : input.weightGrams,
    stones: (input.stones ?? []).map((stone, index) => ({
      quantity: stone.quantity,
      unitPrice: result.stoneUnitPrices[index],
    })),
    optionGroups: groups.map((group, groupIndex) => ({
      id: `g${groupIndex}`,
      name: group.kind,
      kind: group.kind,
      isRequired: group.isRequired,
      values: group.values.map((value, index) => {
        const variant = result.variants.find((v) => v.valueIndex === index);
        return {
          id: `g${groupIndex}v${index}`,
          label: String(index),
          priceDelta:
            group.kind === 'metal'
              ? (variant?.priceDelta ?? 0)
              : value.priceDelta,
          productionDaysDelta: 0,
          isDefault: value.isDefault,
          isAvailable: value.isAvailable,
          weightDeltaGrams: value.weightDeltaGrams,
          metal: value.metalId ? metals.get(value.metalId) : null,
        };
      }),
    })),
  };
  const metalGroupIndex = groups.findIndex((g) => g.kind === 'metal');
  return configureProduct(
    product,
    metalGroupIndex >= 0 ? [`g${metalGroupIndex}v${valueIndex}`] : [],
  ).unitPrice;
}

describe('planProductPrices', () => {
  it('reproduces the sheet price of the default metal on the storefront', () => {
    const result = plan({});
    const goldVariant = result.variants.find((v) => v.metalId === 'gold-585')!;

    expect(goldVariant.isDefault).toBe(true);
    expect(goldVariant.totalPrice).toBe(3_840_000);
    expect(goldVariant.priceDelta).toBe(0);
    expect(result.basePrice).toBe(3_840_000 - goldVariant.metalPrice);
    expect(quote({}, result, 0)).toBe(3_840_000);
    expect(result.warnings).toEqual([]);
  });

  it('prices every other metal with its own calculation', () => {
    const result = plan({});
    const silverVariant = result.variants.find(
      (v) => v.metalId === 'silver-925',
    )!;

    expect(silverVariant.totalPrice).toBeLessThan(3_840_000);
    expect(quote({}, result, 1)).toBe(silverVariant.totalPrice);
  });

  it('includes the default size weight and keeps other surcharges on top', () => {
    const optionGroups: PlanGroup[] = [
      metalGroup('gold-585', 'silver-925'),
      {
        kind: 'size',
        isRequired: true,
        values: [
          {
            metalId: null,
            weightDeltaGrams: 0.5,
            priceDelta: 30_000,
            isDefault: true,
            isAvailable: true,
          },
        ],
      },
    ];
    const result = plan({ optionGroups });
    const goldVariant = result.variants.find((v) => v.metalId === 'gold-585')!;

    expect(goldVariant.weightGrams).toBe(5.5);
    expect(quote({ optionGroups }, result, 0)).toBe(
      goldVariant.totalPrice + 30_000,
    );
  });

  it('calculates stone prices and keeps hand-priced stones', () => {
    const stones: PlanStone[] = [
      {
        quantity: 2,
        unitPrice: 0,
        purchasePrice: 50_000,
        stoneMultiplier: null,
        settingType: 'prong',
        cut: 'oval',
        sizeMm: 2.5,
        settingCost: 0,
      },
      {
        quantity: 1,
        unitPrice: 12_300,
        purchasePrice: null,
        stoneMultiplier: null,
        settingType: null,
        cut: null,
        sizeMm: null,
        settingCost: 0,
      },
    ];
    const result = plan({ stones });
    const goldVariant = result.variants.find((v) => v.metalId === 'gold-585')!;

    expect(result.stoneUnitPrices[0]).toBeGreaterThan(50_000);
    expect(result.stoneUnitPrices[1]).toBe(12_300);
    expect(quote({ stones }, result, 0)).toBe(goldVariant.totalPrice + 12_300);
  });

  it('prices a row of stones as in the calculator', () => {
    const row = (stoneMultiplier: number | null): PlanStone => ({
      quantity: 60,
      unitPrice: 0,
      purchasePrice: 1_000,
      stoneMultiplier,
      settingType: null,
      cut: null,
      sizeMm: null,
      settingCost: 0,
    });
    const unit = (stone: PlanStone) =>
      plan({ stones: [stone] }).stoneUnitPrices;

    // (3,950 UAH / 60 + 5% of 10 UAH) / 0.91, rounded up to 1 UAH.
    expect(unit(row(null))).toEqual([7_300]);
    // (10 UAH × 3 + 5% of 10 UAH) / 0.91.
    expect(unit(row(3))).toEqual([3_400]);
  });

  it('prices stone choices like fixed stones and keeps hand-priced choices', () => {
    const diamond = {
      purchasePrice: 400_000,
      stoneMultiplier: null,
      settingType: 'prong' as const,
      cut: 'round' as const,
      settingCost: 0,
    };
    const optionGroups: PlanGroup[] = [
      metalGroup('gold-585', 'silver-925'),
      {
        kind: 'stone',
        isRequired: true,
        values: [
          {
            metalId: null,
            weightDeltaGrams: 0,
            priceDelta: 0,
            isDefault: true,
            isAvailable: true,
            stoneSizeMm: 3,
            stoneQuantity: 3,
            ...diamond,
          },
          {
            metalId: null,
            weightDeltaGrams: 0,
            priceDelta: 5_000,
            isDefault: false,
            isAvailable: true,
          },
        ],
      },
    ];
    const result = plan({ optionGroups });
    const fixed = plan({
      stones: [{ quantity: 3, unitPrice: 0, sizeMm: 3, ...diamond }],
    });

    expect(result.optionPrices).toEqual([
      {
        groupIndex: 1,
        valueIndex: 0,
        priceDelta: 3 * fixed.stoneUnitPrices[0],
        stone: expect.objectContaining({
          cost: 1_200_000,
          // 12,000 UAH: 50 × 30 + 450 × 5 + 11,500 × 2.
          price: 2_675_000,
          manual: false,
          belowMinimum: false,
        }) as unknown,
      },
    ]);
    expect(result.variants).toEqual(plan({}).variants);
  });

  it('keeps the metal in the manufacturing price without a metal option', () => {
    const result = plan({
      optionGroups: [],
      pricing: { ...pricing, metalId: 'gold-585' },
    });

    expect(result.variants).toHaveLength(1);
    expect(result.variants[0].metalPrice).toBe(0);
    expect(result.basePrice).toBe(3_840_000);
  });

  it('charges the hand-entered metal price when the market price is missing', () => {
    const noRate = metal('gold-585', 'gold', 585, 0, 250_000);
    const input = { metals: new Map([[noRate.id, noRate]]) };
    const optionGroups = [metalGroup('gold-585')];
    const result = plan({ ...input, optionGroups });

    expect(result.warnings).toContain('missing_market_price');
    expect(result.variants[0].metalPrice).toBe(0);
    expect(result.basePrice).toBe(result.variants[0].totalPrice);
  });

  it('warns about a weight without a metal', () => {
    const result = plan({ optionGroups: [] });

    expect(result.warnings).toEqual(['missing_metal']);
  });
});
