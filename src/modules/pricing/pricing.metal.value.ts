import type { MetalFamily } from '../../integrations/database/database.schema';
import type { ProjectResult } from './pricing.engine';
import { purePricePerGram } from './pricing.market';
import type { PricingSettings } from './pricing.settings';
import { inUnits, step } from './pricing.steps';
import type { CalculationStep } from './pricing.steps';

const { money, rate, grams } = inUnits;

/** Metal a customer gives instead of money; any fineness, also old alloys. */
export interface MetalPaymentRow {
  family: MetalFamily;
  /** Parts per thousand, e.g. 583. */
  fineness: number;
  weightGrams: number;
  /** Hand-entered value of the row in kopiykas; `null` is automatic. */
  manualValue: number | null;
}

export interface ValuedMetalRow extends MetalPaymentRow {
  pureGrams: number;
  /** Kopiykas per gram of the pure metal; 0 without a market rate. */
  purePricePerGram: number;
  /** Value at the market price; `null` without a market rate. */
  marketValue: number | null;
  /** Market value after the deduction, whole kopiykas. */
  automaticValue: number | null;
  /** Value to credit; `null` needs a hand-entered one. */
  value: number | null;
}

export interface MetalValuation {
  rows: ValuedMetalRow[];
  /** Part of the market value kept for refining and risk, fraction. */
  deduction: number;
  /** Sum of the values; `null` while a row has none. */
  total: number | null;
}

/**
 * Value of the customer's metal: the pure metal in it at the market price,
 * less the deduction. The supplier markup is what the workshop pays, so it is
 * not credited.
 */
export function valueMetal(
  rows: MetalPaymentRow[],
  rates: ReadonlyMap<string, number>,
  settings: Pick<PricingSettings, 'metalPaymentDeduction'>,
): MetalValuation {
  const deduction = settings.metalPaymentDeduction;
  const valued = rows.map(
    ({ family, fineness, weightGrams, manualValue }): ValuedMetalRow => {
      const purePrice = purePricePerGram(family, rates);
      const pureGrams = (weightGrams * fineness) / 1000;
      const marketValue = purePrice > 0 ? pureGrams * purePrice : null;
      const automaticValue =
        marketValue === null ? null : Math.round(marketValue * (1 - deduction));

      return {
        family,
        fineness,
        weightGrams,
        manualValue,
        pureGrams,
        purePricePerGram: purePrice,
        marketValue,
        automaticValue,
        value: manualValue ?? automaticValue,
      };
    },
  );

  return {
    rows: valued,
    deduction,
    total: valued.reduce<number | null>(
      (total, { value }) =>
        total === null || value === null ? null : total + value,
      0,
    ),
  };
}

export interface MetalPaymentResult extends MetalValuation {
  /** Part of the price the metal covers; `null` while a row has no value. */
  applied: number | null;
  /** Left to pay with money. */
  remaining: number | null;
  /** Value of the metal above the price. */
  excess: number | null;
  /** Payments of the project after the metal, which covers the first ones first. */
  stages: ProjectResult['payments'];
  steps: CalculationStep[];
}

/** Payment with metal; the price and its margins stay as calculated. */
export function payWithMetal(
  valuation: MetalValuation,
  project: Pick<ProjectResult, 'totalPrice' | 'payments'>,
): MetalPaymentResult {
  const { rows, deduction, total } = valuation;
  const applied = total === null ? null : Math.min(total, project.totalPrice);
  const remaining = applied === null ? null : project.totalPrice - applied;
  let left = applied ?? 0;

  return {
    ...valuation,
    applied,
    remaining,
    excess: applied === null ? null : total! - applied,
    stages: project.payments.map(({ key, amount }) => {
      const covered = Math.min(left, amount);
      left -= covered;
      return { key, amount: amount - covered };
    }),
    steps: [
      ...rows.flatMap((row, index) =>
        row.value === null
          ? []
          : [
              step(
                'metalPaymentValue',
                row.value,
                [
                  grams('weight', row.weightGrams),
                  rate('fineness', row.fineness / 1000),
                  money('purePrice', row.purePricePerGram),
                  rate('deduction', deduction),
                ],
                {
                  index,
                  reason: row.manualValue === null ? 'calculated' : 'override',
                  automatic:
                    row.manualValue === null ? null : row.automaticValue,
                },
              ),
            ],
      ),
      ...(remaining === null
        ? []
        : [
            step('metalPaymentRemaining', remaining, [
              money('finalPrice', project.totalPrice),
              money('metalValue', applied!),
            ]),
          ]),
    ],
  };
}
