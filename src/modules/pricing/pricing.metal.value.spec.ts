import { TROY_OUNCE_GRAMS } from './pricing.engine';
import { payWithMetal, valueMetal } from './pricing.metal.value';
import type { MetalPaymentRow } from './pricing.metal.value';

/** 5,315 UAH per gram of pure gold and 60 UAH per gram of pure silver. */
const rates = new Map([
  ['XAU', 5_315 * TROY_OUNCE_GRAMS],
  ['XAG', 60 * TROY_OUNCE_GRAMS],
]);
const settings = { metalPaymentDeduction: 0.1 };

const row = (change: Partial<MetalPaymentRow> = {}): MetalPaymentRow => ({
  family: 'gold',
  fineness: 585,
  weightGrams: 5,
  manualValue: null,
  ...change,
});

const project = {
  totalPrice: 6_000_000,
  payments: [
    { key: 'modelPrepayment' as const, amount: 500_000 },
    { key: 'modelRemainder' as const, amount: 500_000 },
    { key: 'itemPrepayment' as const, amount: 2_500_000 },
    { key: 'itemRemainder' as const, amount: 2_500_000 },
  ],
};

describe('valueMetal', () => {
  it('values the pure metal at the market price less the deduction', () => {
    const { rows, total } = valueMetal([row()], rates, settings);

    expect(rows[0].pureGrams).toBeCloseTo(2.925, 6);
    expect(rows[0].marketValue).toBeCloseTo(1_554_637.5, 3);
    expect(rows[0].value).toBe(1_399_174);
    expect(total).toBe(1_399_174);
  });

  it('adds up rows of different metals', () => {
    const { rows, total } = valueMetal(
      [row(), row({ family: 'silver', fineness: 925, weightGrams: 100 })],
      rates,
      settings,
    );

    // 92.5 g × 60 UAH × 0.9
    expect(rows[1].value).toBe(499_500);
    expect(total).toBe(1_898_674);
  });

  it('prefers a hand-entered value and keeps the automatic one', () => {
    const { rows, total } = valueMetal(
      [row({ manualValue: 1_500_000 })],
      rates,
      settings,
    );

    expect(rows[0].automaticValue).toBe(1_399_174);
    expect(total).toBe(1_500_000);
  });

  it('has no value without a market rate until staff enter one', () => {
    for (const family of ['platinum', 'other'] as const) {
      const unknown = valueMetal([row(), row({ family })], rates, settings);
      expect(unknown.rows[1]).toMatchObject({
        marketValue: null,
        automaticValue: null,
        value: null,
      });
      expect(unknown.total).toBeNull();
      expect(
        valueMetal([row({ family, manualValue: 10_000 })], rates, settings)
          .total,
      ).toBe(10_000);
    }
  });
});

describe('payWithMetal', () => {
  const pay = (...rows: MetalPaymentRow[]) =>
    payWithMetal(valueMetal(rows, rates, settings), project);

  it('covers the first payments first', () => {
    const result = pay(row({ manualValue: 1_200_000 }));

    expect(result).toMatchObject({
      applied: 1_200_000,
      remaining: 4_800_000,
      excess: 0,
    });
    expect(result.stages.map(({ amount }) => amount)).toEqual([
      0, 0, 2_300_000, 2_500_000,
    ]);
    expect(result.steps).toMatchObject([
      { key: 'metalPaymentValue', index: 0, reason: 'override' },
      { key: 'metalPaymentRemaining', result: 4_800_000 },
    ]);
    expect(result.steps[0].automatic).toBe(1_399_174);
  });

  it('never covers more than the price', () => {
    expect(pay(row({ manualValue: 7_000_000 }))).toMatchObject({
      applied: 6_000_000,
      remaining: 0,
      excess: 1_000_000,
    });
  });

  it('leaves the result open while a row has no value', () => {
    const result = pay(row(), row({ family: 'other' }));

    expect(result).toMatchObject({
      total: null,
      applied: null,
      remaining: null,
      excess: null,
      stages: project.payments,
    });
    expect(result.steps).toHaveLength(1);
  });
});
