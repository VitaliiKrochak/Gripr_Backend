import type { SlidingPart } from './pricing.sliding';

/**
 * Explanation of a calculation for staff. The engine records every step from
 * the values it calculates with; the texts belong to the frontend.
 */

export const STEP_KEYS = [
  'purePrice',
  'alloyPrice',
  'purchaseWeight',
  'metal',
  'metalBuffer',
  'metalMarginPerGram',
  'metalMargin',
  'castingTariff',
  'castingPrice',
  'casting',
  'service',
  'stone',
  'setting',
  'fitting',
  'labor',
  'delivery',
  'packaging',
  'consumables',
  'overhead',
  'risk',
  'extraProfit',
  'discount',
  'minProfit',
  'subtotal',
  'urgency',
  'taxAndFee',
  'rounding',
  'profit',
  'modelPay',
  'modelBusinessShare',
  'modelMarkup',
  'modelMinimum',
  'modelRevisions',
  'volumeWeight',
  'metalPaymentValue',
  'metalPaymentRemaining',
] as const;
export type StepKey = (typeof STEP_KEYS)[number];

export const STEP_INPUT_KEYS = [
  'ouncePrice',
  'troyOunce',
  'purePrice',
  'fineness',
  'ligature',
  'supplierMarkup',
  'weight',
  'lossRate',
  'purchaseWeight',
  'alloyPrice',
  'marginPerGram',
  'spotShare',
  'fixedPart',
  'tariff',
  'markup',
  'externalMarkup',
  'castingPrice',
  'quantity',
  'unitCost',
  'unitPrice',
  'multiplier',
  'settingRate',
  'cutFactor',
  'sizeFactor',
  'clientStoneRisk',
  'setterPay',
  'hours',
  'hourlyRate',
  'businessPerHour',
  'minimum',
  'base',
  'rate',
  'profitBefore',
  'amount',
  'taxRate',
  'paymentFeeRate',
  'roundingStep',
  'finalPrice',
  'tax',
  'paymentFee',
  'costs',
  'ownerPay',
  'volume',
  'density',
  'deduction',
  'metalValue',
] as const;
export type StepInputKey = (typeof STEP_INPUT_KEYS)[number];

export const STEP_UNITS = [
  'money',
  'rate',
  'grams',
  'hours',
  'factor',
  'count',
  'cm3',
  'gramsPerCm3',
] as const;
export type StepUnit = (typeof STEP_UNITS)[number];

export const STEP_REASONS = [
  'calculated',
  'sliding',
  'fixed',
  'override',
  'minimum',
  'notNeeded',
  'clientOwned',
] as const;
export type StepReason = (typeof STEP_REASONS)[number];

export interface StepInput {
  key: StepInputKey;
  value: number;
  unit: StepUnit;
}

export interface CalculationStep<Line extends string = string> {
  key: StepKey;
  /** Price line the result is added to; `null` for intermediate values. */
  line: Line | null;
  /** Position of the stone, service, or fitting in the request. */
  index: number | null;
  inputs: StepInput[];
  /** Parts of a sliding margin. */
  tiers: SlidingPart[] | null;
  /** Why this value was used. */
  reason: StepReason;
  result: number;
  /** Automatic value replaced by a fixed or hand-entered one. */
  automatic: number | null;
  unit: StepUnit;
}

const unitInput =
  (unit: StepUnit) =>
  (key: StepInputKey, value: number): StepInput => ({ key, value, unit });

/** Inputs of a step by unit, e.g. `inUnits.money('alloyPrice', alloy)`. */
export const inUnits = {
  money: unitInput('money'),
  rate: unitInput('rate'),
  grams: unitInput('grams'),
  hours: unitInput('hours'),
  factor: unitInput('factor'),
  count: unitInput('count'),
  cm3: unitInput('cm3'),
  gramsPerCm3: unitInput('gramsPerCm3'),
};

export function step<Line extends string = never>(
  key: StepKey,
  result: number,
  inputs: StepInput[],
  details: Partial<
    Omit<CalculationStep<Line>, 'key' | 'result' | 'inputs'>
  > = {},
): CalculationStep<Line> {
  return {
    key,
    line: null,
    index: null,
    inputs,
    tiers: null,
    reason: 'calculated',
    result,
    automatic: null,
    unit: 'money',
    ...details,
  };
}
