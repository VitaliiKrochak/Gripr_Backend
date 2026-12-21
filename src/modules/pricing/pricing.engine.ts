import type { MetalFamily } from '../../integrations/database/database.schema';
import type {
  LaborType,
  MetalPricingProfile,
  PricingScenario,
  PricingSettings,
  ScenarioRates,
  ServiceCategory,
  SettingType,
  StoneCut,
  Worker,
} from './pricing.settings';
import { slidingPrice, stoneRowPrice } from './pricing.sliding';
import type { SlidingPart } from './pricing.sliding';
import { inUnits, step } from './pricing.steps';
import type { CalculationStep, StepReason } from './pricing.steps';

const {
  money,
  rate,
  grams,
  hours: hoursInput,
  factor,
  count,
  cm3,
  gramsPerCm3,
} = inUnits;

/**
 * Pure price calculation of a jewelry item and its 3D model, following the
 * workshop pricing sheet. All money is in kopiykas, all rates are fractions.
 *
 * Every line has a protected cost, a customer price, and a discount base: a
 * discount reduces only the part the business controls (margins), never the
 * metal purchase, the metal buffer, casting, delivery, or the pay of the
 * people doing the work.
 */

export const TROY_OUNCE_GRAMS = 31.1034768;

/** Customer casting tariffs are whole 5 UAH steps. */
const CASTING_STEP = 500;

export interface MetalQuote {
  family: MetalFamily;
  /** Parts per thousand, e.g. 585. */
  fineness: number;
  /** Market price of the pure metal, kopiykas per gram. */
  purePricePerGram: number;
  profile: MetalPricingProfile;
}

export interface ItemServiceInput {
  category: ServiceCategory;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  /** Outside contractors get the scenario markup on top of the price. */
  external: boolean;
}

export interface ItemStoneInput {
  quantity: number;
  /** Purchase price per stone. */
  purchasePrice: number;
  /** Hand-entered multiplier of the purchase price; `null` is automatic. */
  stoneMultiplier: number | null;
  settingType: SettingType | null;
  cut: StoneCut | null;
  sizeMm: number | null;
  /** Customer-supplied stone: no stone sale, the setting stays paid. */
  clientOwned: boolean;
  /** Paid per stone to a hired or outside setter. */
  settingCost: number;
}

export interface ItemFittingInput {
  quantity: number;
  unitCost: number;
  /** Customer price per unit; `null` applies the fittings markup. */
  unitPrice: number | null;
  clientOwned: boolean;
}

/** Manual replacements of automatic values; `null` keeps the automatic one. */
export interface ItemOverrides {
  alloyPricePerGram?: number | null;
  marginPerGram?: number | null;
  lossRate?: number | null;
  metalBuffer?: number | null;
  externalMarkup?: number | null;
  overhead?: number | null;
  risk?: number | null;
  roundingStep?: number | null;
  minProfit?: number | null;
}

export interface ItemInput {
  metal: MetalQuote | null;
  /** The customer supplies the metal: no purchase and no metal margin. */
  clientMetal: boolean;
  /** Approved finished weight in grams. */
  weightGrams: number;
  /** The model `weightGrams` was calculated from; `null` or omitted when entered. */
  weightFromVolume?: { volumeCm3: number; densityGPerCm3: number } | null;
  laborType: LaborType;
  laborHours: number;
  jeweler: Worker;
  setter: Worker;
  scenario: PricingScenario;
  urgency: number;
  discount: number;
  extraProfit: number;
  delivery: number;
  packaging: number;
  consumables: number;
  services: ItemServiceInput[];
  stones: ItemStoneInput[];
  fittings: ItemFittingInput[];
  overrides: ItemOverrides;
}

export const ITEM_LINE_KEYS = [
  'metal',
  'metalBuffer',
  'metalMargin',
  'casting',
  'waxPrint',
  'rubber',
  'coating',
  'engraving',
  'otherServices',
  'stones',
  'setting',
  'fittings',
  'labor',
  'delivery',
  'packaging',
  'consumables',
  'overhead',
  'risk',
  'extraProfit',
  'minProfit',
] as const;
export type ItemLineKey = (typeof ITEM_LINE_KEYS)[number];

export interface PriceLine {
  key: ItemLineKey;
  /** Protected cost that a discount never reduces. */
  cost: number;
  /** Customer price before the discount. */
  price: number;
  /** Part of the price a discount may reduce. */
  discountBase: number;
  discount: number;
  /** Customer price after the discount. */
  final: number;
}

/** Parts of the price with their own margin; the metal lines are one part. */
export const PRICE_PART_KEYS = [
  'metal',
  'casting',
  'waxPrint',
  'rubber',
  'coating',
  'engraving',
  'otherServices',
  'stones',
  'setting',
  'fittings',
  'labor',
  'delivery',
  'packaging',
  'consumables',
  'overhead',
  'risk',
  'extraProfit',
  'minProfit',
  'urgency',
  'rounding',
] as const;
export type PricePartKey = (typeof PRICE_PART_KEYS)[number];

/** Earnings on a cost, before tax and the payment fee. */
export interface PartMargin {
  cost: number;
  /** Customer price after the discount, before tax and the payment fee. */
  price: number;
  profit: number;
  /** Profit as a share of the price; `null` without a price. */
  margin: number | null;
  /** Price divided by the cost; `null` without a cost. */
  multiplier: number | null;
}

export interface PricePart extends PartMargin {
  key: PricePartKey;
  /** The owner's pay for work; it is not counted as profit. */
  ownerPay: number;
}

/** Sale of stones without setting. */
export interface StoneMargin extends PartMargin {
  /** Price before the discount without the hand-entered multiplier. */
  automaticPrice: number;
  /** The multiplier was entered by hand. */
  manual: boolean;
  /** Hand-entered price below the minimum stone multiplier. */
  belowMinimum: boolean;
}

export interface StoneRowResult extends StoneMargin {
  /** Position of the stone in the request. */
  index: number;
}

export const MARGIN_STATUSES = [
  'critical',
  'acceptable',
  'good',
  'strong',
] as const;
export type MarginStatus = (typeof MARGIN_STATUSES)[number];

export interface ItemResult {
  lines: PriceLine[];
  /** Margin of every part; the profits add up to the business profit. */
  parts: PricePart[];
  /** Margin of every row of stones that the business sells. */
  stoneRows: StoneRowResult[];
  /** How the price was calculated, in order. */
  steps: CalculationStep<ItemLineKey>[];
  /** Effective parameters after overrides and the scenario. */
  parameters: {
    alloyPricePerGram: number;
    marginPerGram: number;
    lossRate: number;
    rates: ScenarioRates;
    roundingStep: number;
    minProfit: number;
    castingCostPerGram: number;
    castingPricePerGram: number;
    laborRatePerHour: number;
  };
  purchaseWeightGrams: number;
  lossGrams: number;
  costTotal: number;
  /** Sum of the line prices before tax and payment fee. */
  subtotal: number;
  priceBeforeDiscount: number;
  discount: number;
  finalPrice: number;
  tax: number;
  paymentFee: number;
  ownerPay: number;
  hiredWages: number;
  businessProfit: number;
  /** Business profit as a share of the final price. */
  margin: number;
  /** The same profit without tax and fee in the price, as in `parts`. */
  marginBeforeTax: number;
  marginStatus: MarginStatus;
  /** The business profit is below the configured minimum. */
  belowMinProfit: boolean;
  prepayment: number;
  remainder: number;
}

export interface ModelInput {
  hours: number;
  designer: Worker;
  freeRevisions: number;
  usedRevisions: number;
  /** Price of one paid revision; `null` uses the settings. */
  revisionPrice: number | null;
  discount: number;
  minPrice: number | null;
  roundingStep: number | null;
}

export interface ModelResult {
  /** How the price was calculated, in order. */
  steps: CalculationStep[];
  designerPay: number;
  ownerPay: number;
  hiredWage: number;
  businessFixed: number;
  businessMarkup: number;
  minimumTopUp: number;
  paidRevisions: number;
  revisionsPrice: number;
  discountBase: number;
  priceBeforeDiscount: number;
  discount: number;
  finalPrice: number;
  tax: number;
  paymentFee: number;
  businessProfit: number;
  margin: number;
  marginStatus: MarginStatus;
  prepayment: number;
  remainder: number;
}

export interface ProjectResult {
  totalPrice: number;
  discount: number;
  tax: number;
  paymentFee: number;
  netRevenue: number;
  hiredWages: number;
  ownerPay: number;
  businessProfit: number;
  ownersIncome: number;
  margin: number;
  marginStatus: MarginStatus;
  payments: Array<{
    key:
      'modelPrepayment' | 'modelRemainder' | 'itemPrepayment' | 'itemRemainder';
    amount: number;
  }>;
}

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);
const positive = (value: number) =>
  Number.isFinite(value) ? Math.max(0, value) : 0;
const pick = (override: number | null | undefined, fallback: number) =>
  override == null ? fallback : override;

/** Rounds kopiykas up to the step, ignoring sub-kopiyka noise first. */
export function roundUp(amount: number, step: number): number {
  const kopiykas = Math.round(amount);

  if (kopiykas <= 0) {
    return 0;
  }

  return step > 0 ? Math.ceil(kopiykas / step) * step : kopiykas;
}

/** Splits a final price that already includes tax and the payment fee. */
function grossUp(net: number, settings: PricingSettings, step: number) {
  const share = 1 - settings.taxRate - settings.paymentFeeRate;
  return share <= 0 ? 0 : roundUp(net / share, step);
}

export function partMargin(
  cost: number,
  price: number,
  ownerPay = 0,
): PartMargin {
  const profit = price - cost - ownerPay;
  return {
    cost,
    price,
    profit,
    margin: price > 0 ? profit / price : null,
    multiplier: cost > 0 ? price / cost : null,
  };
}

export function marginStatus(margin: number): MarginStatus {
  if (margin < 0.2) return 'critical';
  if (margin < 0.3) return 'acceptable';
  if (margin < 0.4) return 'good';
  return 'strong';
}

/** Alloy price per gram: pure metal by fineness, plus ligature and supplier markup. */
export function alloyPricePerGram(metal: MetalQuote): number {
  const pureShare = metal.fineness / 1000;
  const cost =
    metal.purePricePerGram * pureShare +
    metal.profile.ligaturePerGram * (1 - pureShare);
  return cost * (1 + metal.profile.purchaseMarkup);
}

/**
 * Metal margin per finished gram: the hand-entered value, else the fixed
 * margin of the metal, else the sliding margin on the alloy price.
 */
export function metalMarginPerGram(
  alloy: number,
  profile: MetalPricingProfile | undefined,
  settings: PricingSettings,
  override?: number | null,
): {
  margin: number;
  /** Value without the hand-entered or fixed one. */
  automatic: number;
  reason: StepReason;
  parts: SlidingPart[];
} {
  const { price, parts } = slidingPrice(alloy, settings.metalTiers);
  const sliding = price - alloy;
  const fixed = profile?.marginPerGram;

  if (override != null) {
    return {
      margin: override,
      automatic: fixed ?? sliding,
      reason: 'override',
      parts,
    };
  }

  return fixed != null
    ? { margin: fixed, automatic: sliding, reason: 'fixed', parts }
    : { margin: sliding, automatic: sliding, reason: 'sliding', parts };
}

/** Casting tariff of the workshop and the price passed to the customer, per gram. */
export function castingTariff(
  metal: MetalQuote,
  settings: PricingSettings,
): { cost: number; price: number } {
  const cost =
    metal.purePricePerGram * metal.profile.castingSpotShare +
    metal.profile.castingFixedPerGram;
  return {
    cost,
    price: roundUp(cost * (1 + settings.castingMarkup), CASTING_STEP),
  };
}

/** Cost of printing wax by volume, or `null` when the volume needs a manual price. */
export function waxPrintCost(
  volumeCm3: number,
  settings: PricingSettings,
  usdRate: number,
): number | null {
  if (volumeCm3 < 0.01) {
    return null;
  }

  const tier = settings.waxPrintTiers.find((t) => volumeCm3 <= t.upToCm3);
  return tier ? tier.usdPerCm3 * usdRate * 100 : null;
}

function sizeFactor(sizeMm: number | null, settings: PricingSettings): number {
  if (sizeMm == null) {
    return 1;
  }

  const tier = settings.sizeFactors.find(
    (t) => t.upToMm == null || sizeMm <= t.upToMm,
  );
  return tier?.factor ?? 1;
}

type SettingInput = Pick<
  ItemStoneInput,
  'settingType' | 'cut' | 'sizeMm' | 'clientOwned'
>;

function settingFactors(
  stone: SettingInput,
  family: MetalFamily,
  settings: PricingSettings,
) {
  return {
    base: stone.settingType
      ? (settings.settingRates[stone.settingType]?.[family] ?? 0)
      : 0,
    cut: stone.cut ? (settings.cutFactors[stone.cut] ?? 1) : 1,
    size: sizeFactor(stone.sizeMm, settings),
    clientRisk: stone.clientOwned ? settings.clientStoneRisk : 0,
  };
}

/** Customer price of setting one stone. */
export function settingPrice(
  stone: SettingInput,
  family: MetalFamily,
  settings: PricingSettings,
): number {
  const factors = settingFactors(stone, family, settings);
  return factors.base * factors.cut * factors.size * (1 + factors.clientRisk);
}

/** Tax, payment fee, and rounding; the same for an item and a 3D model. */
function finalSteps(
  net: number,
  finalPrice: number,
  roundingStep: number,
  settings: PricingSettings,
  reason: StepReason,
): CalculationStep<never>[] {
  const share = 1 - settings.taxRate - settings.paymentFeeRate;
  const withTax = share > 0 ? net / share : 0;
  return [
    step('taxAndFee', withTax, [
      money('amount', net),
      rate('taxRate', settings.taxRate),
      rate('paymentFeeRate', settings.paymentFeeRate),
    ]),
    step(
      'rounding',
      finalPrice,
      [money('amount', withTax), money('roundingStep', roundingStep)],
      { reason },
    ),
  ];
}

const reasonOf = (override: number | null | undefined): StepReason =>
  override == null ? 'calculated' : 'override';

export function calculateItem(
  input: ItemInput,
  settings: PricingSettings,
): ItemResult {
  const scenario = settings.scenarios[input.scenario];
  const rates: ScenarioRates = {
    metalBuffer: pick(input.overrides.metalBuffer, scenario.metalBuffer),
    externalMarkup: pick(
      input.overrides.externalMarkup,
      scenario.externalMarkup,
    ),
    overhead: pick(input.overrides.overhead, scenario.overhead),
    risk: pick(input.overrides.risk, scenario.risk),
  };
  const lossRate = pick(input.overrides.lossRate, settings.lossRate);
  const roundingStep = pick(
    input.overrides.roundingStep,
    settings.roundingStep,
  );
  const minProfit = pick(input.overrides.minProfit, settings.minProfit);
  const metal = input.metal;
  const family: MetalFamily = metal?.family ?? 'other';
  const profile = metal?.profile;

  const weight = positive(input.weightGrams);
  const purchaseWeight = lossRate < 1 ? weight / (1 - lossRate) : weight;
  const alloy = pick(
    input.overrides.alloyPricePerGram,
    metal ? alloyPricePerGram(metal) : 0,
  );
  const metalMargin = metalMarginPerGram(
    alloy,
    profile,
    settings,
    input.overrides.marginPerGram,
  );
  const marginPerGram = metalMargin.margin;
  const casting = metal
    ? castingTariff(metal, settings)
    : { cost: 0, price: 0 };
  const steps: CalculationStep<ItemLineKey>[] = [];

  const lines = new Map<
    ItemLineKey,
    Omit<PriceLine, 'key' | 'discount' | 'final'>
  >();
  const line = (key: ItemLineKey, cost: number, price: number, base = 0) =>
    lines.set(key, { cost, price, discountBase: positive(base) });

  const metalCost = input.clientMetal ? 0 : purchaseWeight * alloy;
  line('metal', metalCost, metalCost);
  line(
    'metalBuffer',
    metalCost * rates.metalBuffer,
    metalCost * rates.metalBuffer,
  );
  const margin = input.clientMetal ? 0 : weight * marginPerGram;
  line('metalMargin', 0, margin, margin);
  const castingPrice =
    casting.price * purchaseWeight * (1 + rates.externalMarkup);
  line('casting', casting.cost * purchaseWeight, castingPrice);

  if (metal && metal.purePricePerGram > 0) {
    steps.push(
      step('purePrice', metal.purePricePerGram, [
        money('ouncePrice', metal.purePricePerGram * TROY_OUNCE_GRAMS),
        grams('troyOunce', TROY_OUNCE_GRAMS),
      ]),
    );
  }

  if (input.weightFromVolume) {
    const { volumeCm3, densityGPerCm3 } = input.weightFromVolume;
    steps.push(
      step(
        'volumeWeight',
        weight,
        [cm3('volume', volumeCm3), gramsPerCm3('density', densityGPerCm3)],
        { unit: 'grams' },
      ),
    );
  }

  if (weight > 0) {
    steps.push(
      step(
        'purchaseWeight',
        purchaseWeight,
        [grams('weight', weight), rate('lossRate', lossRate)],
        { unit: 'grams', reason: reasonOf(input.overrides.lossRate) },
      ),
    );
  }

  if (weight > 0 && input.clientMetal) {
    steps.push(
      step('metal', 0, [grams('purchaseWeight', purchaseWeight)], {
        line: 'metal',
        reason: 'clientOwned',
      }),
    );
  } else if (weight > 0 && alloy > 0) {
    steps.push(
      step(
        'alloyPrice',
        alloy,
        metal
          ? [
              money('purePrice', metal.purePricePerGram),
              rate('fineness', metal.fineness / 1000),
              money('ligature', metal.profile.ligaturePerGram),
              rate('supplierMarkup', metal.profile.purchaseMarkup),
            ]
          : [],
        {
          reason: reasonOf(input.overrides.alloyPricePerGram),
          automatic:
            metal && input.overrides.alloyPricePerGram != null
              ? alloyPricePerGram(metal)
              : null,
        },
      ),
      step(
        'metal',
        metalCost,
        [grams('purchaseWeight', purchaseWeight), money('alloyPrice', alloy)],
        { line: 'metal' },
      ),
      step(
        'metalBuffer',
        metalCost * rates.metalBuffer,
        [money('base', metalCost), rate('rate', rates.metalBuffer)],
        {
          line: 'metalBuffer',
          reason: reasonOf(input.overrides.metalBuffer),
        },
      ),
    );
  }

  if (margin > 0) {
    const isSliding = metalMargin.reason === 'sliding';
    steps.push(
      step('metalMarginPerGram', marginPerGram, [money('alloyPrice', alloy)], {
        reason: metalMargin.reason,
        tiers: isSliding ? metalMargin.parts : null,
        automatic: isSliding ? null : metalMargin.automatic,
      }),
      step(
        'metalMargin',
        margin,
        [grams('weight', weight), money('marginPerGram', marginPerGram)],
        { line: 'metalMargin' },
      ),
    );
  }

  if (metal && castingPrice > 0) {
    steps.push(
      step('castingTariff', casting.cost, [
        money('purePrice', metal.purePricePerGram),
        rate('spotShare', metal.profile.castingSpotShare),
        money('fixedPart', metal.profile.castingFixedPerGram),
      ]),
      step('castingPrice', casting.price, [
        money('tariff', casting.cost),
        rate('markup', settings.castingMarkup),
        money('roundingStep', CASTING_STEP),
      ]),
      step(
        'casting',
        castingPrice,
        [
          grams('purchaseWeight', purchaseWeight),
          money('castingPrice', casting.price),
          rate('externalMarkup', rates.externalMarkup),
        ],
        { line: 'casting' },
      ),
    );
  }

  const serviceLine = (key: ItemLineKey, category: ServiceCategory) => {
    const rows = input.services.filter((s) => s.category === category);
    const cost = sum(
      rows.map((s) => positive(s.quantity) * positive(s.unitCost)),
    );
    let price = 0;

    for (const row of rows) {
      const quantity = positive(row.quantity);
      const unitPrice = positive(row.unitPrice);
      const externalMarkup = row.external ? rates.externalMarkup : 0;
      const rowPrice = quantity * unitPrice * (1 + externalMarkup);
      price += rowPrice;
      steps.push(
        step(
          'service',
          rowPrice,
          [
            count('quantity', quantity),
            money('unitPrice', unitPrice),
            rate('externalMarkup', externalMarkup),
          ],
          { line: key, index: input.services.indexOf(row) },
        ),
      );
    }

    line(key, cost, price, price - cost);
  };
  serviceLine('waxPrint', 'wax_print');
  serviceLine('rubber', 'rubber');
  serviceLine('coating', 'coating');
  serviceLine('engraving', 'engraving');
  serviceLine('otherServices', 'other');

  const discountRate = Math.min(1, positive(input.discount));
  const stoneRows: StoneRowResult[] = [];
  let stoneCost = 0;
  let stonePrice = 0;
  let stoneDiscountBase = 0;

  for (const [index, stone] of input.stones.entries()) {
    const quantity = positive(stone.quantity);
    const purchasePrice = positive(stone.purchasePrice);

    if (stone.clientOwned) {
      steps.push(
        step('stone', 0, [count('quantity', quantity)], {
          line: 'stones',
          index,
          reason: 'clientOwned',
        }),
      );
      continue;
    }

    const row = stoneRowPrice(
      { quantity, purchasePrice, stoneMultiplier: stone.stoneMultiplier },
      settings,
    );

    if (row.cost === 0) {
      continue;
    }

    // A discount keeps the minimum price, which covers the risk of damage.
    const base = positive(row.price - row.minimumPrice);
    const manual = row.reason === 'override';
    const isSliding = row.reason === 'sliding';
    stoneCost += row.cost;
    stonePrice += row.price;
    stoneDiscountBase += base;
    stoneRows.push({
      index,
      ...partMargin(row.cost, row.price - base * discountRate),
      automaticPrice: row.automaticPrice,
      manual,
      belowMinimum: row.belowMinimum,
    });
    steps.push(
      step(
        'stone',
        row.price,
        [
          count('quantity', quantity),
          money('unitCost', purchasePrice),
          factor('multiplier', row.price / row.cost),
        ],
        {
          line: 'stones',
          index,
          reason: row.reason,
          tiers: isSliding ? row.parts : null,
          automatic: manual ? row.automaticPrice : null,
        },
      ),
    );
  }

  line('stones', stoneCost, stonePrice, stoneDiscountBase);

  let settingCost = 0;
  let settingMargin = 0;

  for (const [index, stone] of input.stones.entries()) {
    const quantity = positive(stone.quantity);
    const cost = quantity * positive(stone.settingCost);
    const price = quantity * settingPrice(stone, family, settings);
    settingCost += cost;
    settingMargin += Math.max(0, price - cost);

    if (price > 0 || cost > 0) {
      const factors = settingFactors(stone, family, settings);
      steps.push(
        step(
          'setting',
          Math.max(price, cost),
          [
            count('quantity', quantity),
            money('settingRate', factors.base),
            factor('cutFactor', factors.cut),
            factor('sizeFactor', factors.size),
            rate('clientStoneRisk', factors.clientRisk),
            money('setterPay', positive(stone.settingCost)),
          ],
          {
            line: 'setting',
            index,
            // The price never goes below the pay of the setter.
            reason: cost > price ? 'minimum' : 'calculated',
          },
        ),
      );
    }
  }

  const ownerSetting = input.setter === 'owner' ? settingMargin : 0;
  line(
    'setting',
    settingCost,
    settingCost + settingMargin,
    settingMargin - ownerSetting,
  );

  const fittingCost = sum(
    input.fittings.map((f) =>
      f.clientOwned ? 0 : positive(f.quantity) * positive(f.unitCost),
    ),
  );
  let fittingPrice = 0;

  for (const [index, fitting] of input.fittings.entries()) {
    const quantity = positive(fitting.quantity);

    if (fitting.clientOwned) {
      steps.push(
        step('fitting', 0, [count('quantity', quantity)], {
          line: 'fittings',
          index,
          reason: 'clientOwned',
        }),
      );
      continue;
    }

    const unitCost = positive(fitting.unitCost);
    const automatic = quantity * unitCost * (1 + settings.fittingsMarkup);
    const manual = fitting.unitPrice != null;
    const price = manual ? quantity * positive(fitting.unitPrice!) : automatic;
    fittingPrice += price;
    steps.push(
      step(
        'fitting',
        price,
        manual
          ? [
              count('quantity', quantity),
              money('unitPrice', positive(fitting.unitPrice!)),
            ]
          : [
              count('quantity', quantity),
              money('unitCost', unitCost),
              rate('markup', settings.fittingsMarkup),
            ],
        {
          line: 'fittings',
          index,
          reason: reasonOf(fitting.unitPrice),
          automatic: manual ? automatic : null,
        },
      ),
    );
  }

  line('fittings', fittingCost, fittingPrice, fittingPrice - fittingCost);

  const hours = input.laborType === 'none' ? 0 : positive(input.laborHours);
  const hired = input.jeweler === 'hired';
  const laborRate =
    hours === 0
      ? 0
      : hired
        ? settings.jeweler.hired.ratePerHour
        : input.laborType === 'complex'
          ? (profile?.laborRateComplex ?? 0)
          : (profile?.laborRateBasic ?? 0);
  const businessPerHour =
    hours > 0 && hired ? settings.jeweler.hired.businessPerHour : 0;
  const laborMarkup = hired
    ? settings.jeweler.hired.markup
    : settings.jeweler.ownerMarkup;
  const minLabor =
    hours === 0
      ? 0
      : input.laborType === 'complex'
        ? (profile?.minLaborComplex ?? 0)
        : (profile?.minLaborBasic ?? 0);
  const laborPay = hours * laborRate;
  const laborByHours = (laborPay + hours * businessPerHour) * (1 + laborMarkup);
  const laborPrice = hours === 0 ? 0 : Math.max(laborByHours, minLabor);
  const hiredLabor = hired ? laborPay : 0;
  const ownerLabor = hired ? 0 : laborPay;
  line('labor', hiredLabor, laborPrice, laborPrice - hiredLabor - ownerLabor);

  if (hours > 0) {
    steps.push(
      step(
        'labor',
        laborPrice,
        [
          hoursInput('hours', hours),
          money('hourlyRate', laborRate),
          money('businessPerHour', businessPerHour),
          rate('markup', laborMarkup),
          money('minimum', minLabor),
        ],
        {
          line: 'labor',
          reason: minLabor > laborByHours ? 'minimum' : 'calculated',
        },
      ),
    );
  }

  for (const key of ['delivery', 'packaging', 'consumables'] as const) {
    const amount = positive(input[key]);
    line(key, amount, amount);

    if (amount > 0) {
      steps.push(step(key, amount, [], { line: key, reason: 'fixed' }));
    }
  }

  const costOf = (keys: ItemLineKey[]) =>
    sum(keys.map((k) => lines.get(k)?.cost ?? 0));
  const overheadBase = costOf([
    'casting',
    'waxPrint',
    'rubber',
    'coating',
    'engraving',
    'otherServices',
    'stones',
    'setting',
    'fittings',
    'labor',
    'delivery',
    'packaging',
    'consumables',
  ]);
  const overhead = rates.overhead * overheadBase;
  line('overhead', overhead, overhead);
  const riskBase = costOf([
    'metal',
    'metalBuffer',
    'metalMargin',
    'casting',
    'waxPrint',
    'rubber',
    'coating',
    'engraving',
    'otherServices',
    'stones',
    'setting',
    'fittings',
  ]);
  const risk = rates.risk * riskBase;
  line('risk', risk, risk);
  steps.push(
    step(
      'overhead',
      overhead,
      [money('base', overheadBase), rate('rate', rates.overhead)],
      { line: 'overhead', reason: reasonOf(input.overrides.overhead) },
    ),
    step('risk', risk, [money('base', riskBase), rate('rate', rates.risk)], {
      line: 'risk',
      reason: reasonOf(input.overrides.risk),
    }),
  );

  if (positive(input.extraProfit) > 0) {
    steps.push(
      step('extraProfit', positive(input.extraProfit), [], {
        line: 'extraProfit',
        reason: 'fixed',
      }),
    );
  }

  line(
    'extraProfit',
    0,
    positive(input.extraProfit),
    positive(input.extraProfit),
  );

  const priced = [...lines.entries()].map(([key, value]) => {
    const discount = value.discountBase * discountRate;
    return { key, ...value, discount, final: value.price - discount };
  });
  const ownerPay = ownerLabor + ownerSetting;
  const marginBeforeMinimum =
    sum(priced.map((l) => l.final)) - sum(priced.map((l) => l.cost)) - ownerPay;
  const topUp = Math.max(0, minProfit - marginBeforeMinimum);

  if (discountRate > 0) {
    steps.push(
      step('discount', -sum(priced.map((l) => l.discount)), [
        money('base', sum(priced.map((l) => l.discountBase))),
        rate('rate', discountRate),
      ]),
    );
  }

  steps.push(
    step(
      'minProfit',
      topUp,
      [money('minimum', minProfit), money('profitBefore', marginBeforeMinimum)],
      { line: 'minProfit', reason: topUp > 0 ? 'minimum' : 'notNeeded' },
    ),
  );
  priced.push({
    key: 'minProfit',
    cost: 0,
    price: topUp,
    discountBase: 0,
    discount: 0,
    final: topUp,
  });

  const costTotal = sum(priced.map((l) => l.cost));
  const subtotal = sum(priced.map((l) => l.price));
  const urgency = positive(input.urgency);
  const priceBeforeDiscount =
    subtotal === 0
      ? 0
      : grossUp(subtotal * (1 + urgency), settings, roundingStep);
  const afterDiscount = sum(priced.map((l) => l.final));
  const finalPrice =
    afterDiscount === 0
      ? 0
      : grossUp(afterDiscount * (1 + urgency), settings, roundingStep);
  const tax = finalPrice * settings.taxRate;
  const paymentFee = finalPrice * settings.paymentFeeRate;
  const businessProfit = Math.max(
    0,
    finalPrice - tax - paymentFee - costTotal - ownerPay,
  );
  const itemMargin = finalPrice === 0 ? 0 : businessProfit / finalPrice;
  const netPrice = finalPrice - tax - paymentFee;
  const withUrgency = afterDiscount * (1 + urgency);

  steps.push(step('subtotal', afterDiscount, []));

  if (urgency > 0) {
    steps.push(
      step('urgency', withUrgency, [
        money('amount', afterDiscount),
        rate('rate', urgency),
      ]),
    );
  }

  steps.push(
    ...finalSteps(
      withUrgency,
      finalPrice,
      roundingStep,
      settings,
      reasonOf(input.overrides.roundingStep),
    ),
    step('profit', businessProfit, [
      money('finalPrice', finalPrice),
      money('tax', tax),
      money('paymentFee', paymentFee),
      money('costs', costTotal),
      money('ownerPay', ownerPay),
    ]),
  );

  const byKey = new Map(priced.map((l) => [l.key, l]));
  const partOf = (key: PricePartKey): PricePart => {
    if (key === 'urgency' || key === 'rounding') {
      const price =
        key === 'urgency'
          ? withUrgency - afterDiscount
          : netPrice - withUrgency;
      return { key, ownerPay: 0, ...partMargin(0, price) };
    }

    const keys: ItemLineKey[] =
      key === 'metal' ? ['metal', 'metalBuffer', 'metalMargin'] : [key];
    const partPay =
      key === 'labor' ? ownerLabor : key === 'setting' ? ownerSetting : 0;
    return {
      key,
      ownerPay: partPay,
      ...partMargin(
        sum(keys.map((k) => byKey.get(k)?.cost ?? 0)),
        sum(keys.map((k) => byKey.get(k)?.final ?? 0)),
        partPay,
      ),
    };
  };
  const prepayment =
    finalPrice === 0
      ? 0
      : Math.round((finalPrice * settings.itemPrepayment) / 100) * 100;

  return {
    lines: priced,
    parts: PRICE_PART_KEYS.map(partOf).filter((p) => p.cost || p.price),
    stoneRows,
    steps,
    parameters: {
      alloyPricePerGram: alloy,
      marginPerGram,
      lossRate,
      rates,
      roundingStep,
      minProfit,
      castingCostPerGram: casting.cost,
      castingPricePerGram: casting.price,
      laborRatePerHour: laborRate,
    },
    purchaseWeightGrams: purchaseWeight,
    lossGrams: purchaseWeight - weight,
    costTotal,
    subtotal,
    priceBeforeDiscount,
    discount: Math.max(0, priceBeforeDiscount - finalPrice),
    finalPrice,
    tax,
    paymentFee,
    ownerPay,
    hiredWages: hiredLabor,
    businessProfit,
    margin: itemMargin,
    marginBeforeTax: netPrice > 0 ? businessProfit / netPrice : 0,
    marginStatus: marginStatus(itemMargin),
    belowMinProfit: finalPrice > 0 && businessProfit + 1 < minProfit,
    prepayment,
    remainder: Math.max(0, finalPrice - prepayment),
  };
}

export function calculateModel(
  input: ModelInput,
  settings: PricingSettings,
): ModelResult {
  const rates =
    input.designer === 'hired'
      ? settings.modeling.hired
      : settings.modeling.owner;
  const hours = positive(input.hours);
  const roundingStep = pick(input.roundingStep, settings.roundingStep);
  const designerPay = hours * rates.ratePerHour;
  const businessFixed =
    input.designer === 'hired' ? hours * rates.businessPerHour : 0;
  const businessMarkup = (designerPay + businessFixed) * rates.markup;
  const minPrice = pick(input.minPrice, settings.modeling.minPrice);
  const minimumTopUp =
    hours === 0
      ? 0
      : Math.max(0, minPrice - (designerPay + businessFixed + businessMarkup));
  const paidRevisions = Math.max(
    0,
    positive(input.usedRevisions) - positive(input.freeRevisions),
  );
  const revisionsPrice =
    paidRevisions * pick(input.revisionPrice, settings.modeling.revisionPrice);
  const discountBase =
    businessFixed + businessMarkup + minimumTopUp + revisionsPrice;
  const discount = discountBase * Math.min(1, positive(input.discount));
  const beforeDiscount = designerPay + discountBase;
  const afterDiscount = beforeDiscount - discount;
  const initialModel = afterDiscount - revisionsPrice;

  const finalPrice =
    afterDiscount === 0 ? 0 : grossUp(afterDiscount, settings, roundingStep);
  const priceBeforeDiscount =
    beforeDiscount === 0 ? 0 : grossUp(beforeDiscount, settings, roundingStep);
  const tax = finalPrice * settings.taxRate;
  const paymentFee = finalPrice * settings.paymentFeeRate;
  const businessProfit = Math.max(
    0,
    finalPrice - tax - paymentFee - designerPay,
  );
  const margin = finalPrice === 0 ? 0 : businessProfit / finalPrice;
  const prepayment =
    initialModel === 0
      ? 0
      : Math.round(
          (grossUp(initialModel, settings, roundingStep) *
            settings.modeling.prepayment) /
            100,
        ) * 100;

  const steps: CalculationStep[] = [];

  if (hours > 0) {
    steps.push(
      step('modelPay', designerPay, [
        hoursInput('hours', hours),
        money('hourlyRate', rates.ratePerHour),
      ]),
    );

    if (businessFixed > 0) {
      steps.push(
        step('modelBusinessShare', businessFixed, [
          hoursInput('hours', hours),
          money('businessPerHour', rates.businessPerHour),
        ]),
      );
    }

    steps.push(
      step('modelMarkup', businessMarkup, [
        money('base', designerPay + businessFixed),
        rate('rate', rates.markup),
      ]),
      step(
        'modelMinimum',
        minimumTopUp,
        [
          money('minimum', minPrice),
          money('amount', designerPay + businessFixed + businessMarkup),
        ],
        { reason: minimumTopUp > 0 ? 'minimum' : 'notNeeded' },
      ),
    );
  }

  if (paidRevisions > 0) {
    steps.push(
      step(
        'modelRevisions',
        revisionsPrice,
        [
          count('quantity', paidRevisions),
          money('unitPrice', revisionsPrice / paidRevisions),
        ],
        { reason: reasonOf(input.revisionPrice) },
      ),
    );
  }

  if (discount > 0) {
    steps.push(
      step('discount', -discount, [
        money('base', discountBase),
        rate('rate', Math.min(1, positive(input.discount))),
      ]),
    );
  }

  steps.push(
    step('subtotal', afterDiscount, []),
    ...finalSteps(
      afterDiscount,
      finalPrice,
      roundingStep,
      settings,
      reasonOf(input.roundingStep),
    ),
    step('profit', businessProfit, [
      money('finalPrice', finalPrice),
      money('tax', tax),
      money('paymentFee', paymentFee),
      money('costs', input.designer === 'hired' ? designerPay : 0),
      money('ownerPay', input.designer === 'owner' ? designerPay : 0),
    ]),
  );

  return {
    steps,
    designerPay,
    ownerPay: input.designer === 'owner' ? designerPay : 0,
    hiredWage: input.designer === 'hired' ? designerPay : 0,
    businessFixed,
    businessMarkup,
    minimumTopUp,
    paidRevisions,
    revisionsPrice,
    discountBase,
    priceBeforeDiscount,
    discount: Math.max(0, priceBeforeDiscount - finalPrice),
    finalPrice,
    tax,
    paymentFee,
    businessProfit,
    margin,
    marginStatus: marginStatus(margin),
    prepayment,
    remainder: Math.max(0, finalPrice - prepayment),
  };
}

/** Combines the 3D model and the item into one project with four payments. */
export function combineProject(
  item: ItemResult,
  model: ModelResult | null,
): ProjectResult {
  const totalPrice = item.finalPrice + (model?.finalPrice ?? 0);
  const tax = item.tax + (model?.tax ?? 0);
  const paymentFee = item.paymentFee + (model?.paymentFee ?? 0);
  const ownerPay = item.ownerPay + (model?.ownerPay ?? 0);
  const businessProfit = item.businessProfit + (model?.businessProfit ?? 0);
  const margin = totalPrice === 0 ? 0 : businessProfit / totalPrice;

  return {
    totalPrice,
    discount: item.discount + (model?.discount ?? 0),
    tax,
    paymentFee,
    netRevenue: totalPrice - tax - paymentFee,
    hiredWages: item.hiredWages + (model?.hiredWage ?? 0),
    ownerPay,
    businessProfit,
    ownersIncome: ownerPay + businessProfit,
    margin,
    marginStatus: marginStatus(margin),
    payments: [
      ...(model
        ? [
            { key: 'modelPrepayment' as const, amount: model.prepayment },
            { key: 'modelRemainder' as const, amount: model.remainder },
          ]
        : []),
      { key: 'itemPrepayment' as const, amount: item.prepayment },
      { key: 'itemRemainder' as const, amount: item.remainder },
    ],
  };
}

/**
 * Customer price of one extra gram of finished metal in the default scenario.
 * Used as the metal price per gram, so size and weight changes are priced
 * with the same rules as the whole item.
 */
export function marginalPricePerGram(
  metal: MetalQuote,
  settings: PricingSettings,
): number {
  const rates = settings.scenarios[settings.defaultScenario];
  const share = 1 - settings.taxRate - settings.paymentFeeRate;

  if (share <= 0 || settings.lossRate >= 1) {
    return 0;
  }

  const perFinishedGram = 1 / (1 - settings.lossRate);
  const alloyPrice = alloyPricePerGram(metal);
  const alloy = alloyPrice * perFinishedGram;
  const casting = castingTariff(metal, settings);
  const metalWithBuffer = alloy * (1 + rates.metalBuffer);
  const castingCost = casting.cost * perFinishedGram;
  const net =
    metalWithBuffer +
    metalMarginPerGram(alloyPrice, metal.profile, settings).margin +
    casting.price * perFinishedGram * (1 + rates.externalMarkup) +
    castingCost * rates.overhead +
    (metalWithBuffer + castingCost) * rates.risk;

  return Math.round(net / share);
}
