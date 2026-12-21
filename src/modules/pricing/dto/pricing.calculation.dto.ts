import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { METAL_FAMILIES } from '../../../integrations/database/database.schema';
import type { MetalFamily } from '../../../integrations/database/database.schema';
import {
  ProductOptionGroupInputDto,
  ProductStoneInputDto,
} from '../../catalog/dto/product.dto';
import {
  MetalPaymentRowDto,
  MetalValuationDto,
} from './pricing.metal.payment.dto';
import {
  ITEM_LINE_KEYS,
  MARGIN_STATUSES,
  PRICE_PART_KEYS,
} from '../pricing.engine';
import type {
  ItemLineKey,
  MarginStatus,
  PricePartKey,
} from '../pricing.engine';
import {
  LABOR_TYPES,
  PRICING_SCENARIOS,
  SETTING_TYPES,
  STONE_CUTS,
  WORKERS,
} from '../pricing.settings';
import type {
  LaborType,
  PricingScenario,
  SettingType,
  StoneCut,
  Worker,
} from '../pricing.settings';
import {
  STEP_INPUT_KEYS,
  STEP_KEYS,
  STEP_REASONS,
  STEP_UNITS,
} from '../pricing.steps';
import type {
  StepInputKey,
  StepKey,
  StepReason,
  StepUnit,
} from '../pricing.steps';
import { PLAN_WARNINGS } from '../product.price.plan';
import type { PlanWarning } from '../product.price.plan';
import {
  PricingFittingInputDto,
  PricingOverridesDto,
  PricingServiceInputDto,
  ProductPricingDto,
} from './product.pricing.dto';
import { ScenarioRatesDto } from './pricing.settings.dto';

export class CalculatorStoneDto {
  @IsNumber()
  @Min(0)
  quantity: number;

  /** Purchase price per stone, kopiykas. */
  @IsInt()
  @Min(0)
  purchasePrice: number;

  /**
   * Hand-entered multiplier of the purchase price, may be below the minimum;
   * `null` uses the sliding margin.
   */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000)
  stoneMultiplier: number | null = null;

  @ApiProperty({ enum: SETTING_TYPES, nullable: true, required: false })
  @IsOptional()
  @IsIn(SETTING_TYPES)
  settingType: SettingType | null = null;

  @ApiProperty({ enum: STONE_CUTS, nullable: true, required: false })
  @IsOptional()
  @IsIn(STONE_CUTS)
  cut: StoneCut | null = null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  sizeMm: number | null = null;

  /** Customer-supplied stone: no stone sale, the setting stays paid. */
  @IsOptional()
  @IsBoolean()
  clientOwned = false;

  /** Paid per stone to a hired or outside setter, kopiykas. */
  @IsOptional()
  @IsInt()
  @Min(0)
  settingCost = 0;
}

export class CalculatorFittingDto extends PricingFittingInputDto {
  @IsOptional()
  @IsBoolean()
  clientOwned = false;
}

export class CalculatorModelDto {
  @IsNumber()
  @Min(0)
  @Max(1000)
  hours: number;

  @ApiProperty({ enum: WORKERS })
  @IsIn(WORKERS)
  designer: Worker;

  @IsInt()
  @Min(0)
  freeRevisions: number;

  @IsInt()
  @Min(0)
  usedRevisions: number;

  /** Kopiykas; `null` uses the settings. */
  @IsOptional()
  @IsInt()
  @Min(0)
  revisionPrice: number | null = null;

  @IsNumber()
  @Min(0)
  @Max(1)
  discount: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  minPrice: number | null = null;

  @IsOptional()
  @IsInt()
  @Min(1)
  roundingStep: number | null = null;
}

/** Standalone price calculation of one item and an optional 3D model. */
export class CalculatePriceDto {
  @IsOptional()
  @IsUUID()
  metalId: string | null = null;

  /** The customer supplies the metal: no purchase and no metal margin. */
  @IsOptional()
  @IsBoolean()
  clientMetal = false;

  /**
   * Approved finished weight, grams. Without it the weight is calculated from
   * `modelVolumeCm3`; one of the two is required.
   */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10_000)
  weightGrams: number | null = null;

  /** Volume of the 3D model of the piece; 1 cm³ is 1 ml of a model file. */
  @IsOptional()
  @IsNumber()
  @Min(0.0001)
  @Max(1000)
  modelVolumeCm3: number | null = null;

  /** Metal the customer pays with; it does not change the price. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => MetalPaymentRowDto)
  metalPayments: MetalPaymentRowDto[] = [];

  @ApiProperty({ enum: LABOR_TYPES })
  @IsIn(LABOR_TYPES)
  laborType: LaborType;

  @IsNumber()
  @Min(0)
  @Max(1000)
  laborHours: number;

  @ApiProperty({ enum: WORKERS })
  @IsIn(WORKERS)
  jeweler: Worker;

  @ApiProperty({ enum: WORKERS })
  @IsIn(WORKERS)
  setter: Worker;

  @ApiProperty({ enum: PRICING_SCENARIOS, nullable: true, required: false })
  @IsOptional()
  @IsIn(PRICING_SCENARIOS)
  scenario: PricingScenario | null = null;

  @IsNumber()
  @Min(0)
  @Max(5)
  urgency: number;

  /** Discount on the margins, fraction. */
  @IsNumber()
  @Min(0)
  @Max(1)
  discount: number;

  @IsInt()
  @Min(0)
  extraProfit: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  delivery: number | null = null;

  @IsOptional()
  @IsInt()
  @Min(0)
  packaging: number | null = null;

  @IsOptional()
  @IsInt()
  @Min(0)
  consumables: number | null = null;

  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PricingServiceInputDto)
  services: PricingServiceInputDto[];

  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CalculatorStoneDto)
  stones: CalculatorStoneDto[];

  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CalculatorFittingDto)
  fittings: CalculatorFittingDto[];

  @ValidateNested()
  @Type(() => PricingOverridesDto)
  overrides: PricingOverridesDto;

  /** 3D model stage; `null` or omitted when the model already exists. */
  @ApiProperty({ type: CalculatorModelDto, nullable: true, required: false })
  @IsOptional()
  @ValidateNested()
  @Type(() => CalculatorModelDto)
  model: CalculatorModelDto | null = null;
}

export class PriceLineDto {
  @ApiProperty({ enum: ITEM_LINE_KEYS })
  key: ItemLineKey;
  /** Protected cost that a discount never reduces. */
  cost: number;
  price: number;
  /** Part of the price a discount may reduce. */
  discountBase: number;
  discount: number;
  final: number;
}

/** Earnings on a cost, before tax and the payment fee. Money in kopiykas. */
export class PartMarginDto {
  cost: number;
  /** Customer price after the discount, before tax and the payment fee. */
  price: number;
  profit: number;
  /** Profit as a share of the price; `null` without a price. */
  @ApiProperty({ type: Number, nullable: true })
  margin: number | null;
  /** Price divided by the cost; `null` without a cost. */
  @ApiProperty({ type: Number, nullable: true })
  multiplier: number | null;
}

export class PricePartDto extends PartMarginDto {
  /** `metal` includes the metal buffer and the metal margin. */
  @ApiProperty({ enum: PRICE_PART_KEYS })
  key: PricePartKey;
  /** The owner's pay for work; it is not counted as profit. */
  ownerPay: number;
}

export class StoneMarginDto extends PartMarginDto {
  /** Price before the discount without the hand-entered multiplier. */
  automaticPrice: number;
  /** The multiplier was entered by hand. */
  manual: boolean;
  /** Hand-entered price below the minimum stone multiplier. */
  belowMinimum: boolean;
}

export class StoneRowResultDto extends StoneMarginDto {
  /** Position of the stone in the request. */
  index: number;
}

export class StepInputDto {
  @ApiProperty({ enum: STEP_INPUT_KEYS })
  key: StepInputKey;
  value: number;
  @ApiProperty({ enum: STEP_UNITS })
  unit: StepUnit;
}

/** Part of a cost priced by one tier of a sliding margin. */
export class SlidingPartDto {
  from: number;
  @ApiProperty({ type: Number, nullable: true })
  upTo: number | null;
  multiplier: number;
  cost: number;
  price: number;
}

/** One step of the calculation; the frontend turns the keys into texts. */
export class CalculationStepDto {
  @ApiProperty({ enum: STEP_KEYS })
  key: StepKey;
  /** Price line the result is added to; `null` for intermediate values. */
  @ApiProperty({ enum: ITEM_LINE_KEYS, nullable: true })
  line: string | null;
  /** Position of the stone, service, or fitting in the request. */
  @ApiProperty({ type: Number, nullable: true })
  index: number | null;
  @ApiProperty({ type: [StepInputDto] })
  inputs: StepInputDto[];
  @ApiProperty({ type: [SlidingPartDto], nullable: true })
  tiers: SlidingPartDto[] | null;
  /** Why this value was used. */
  @ApiProperty({ enum: STEP_REASONS })
  reason: StepReason;
  result: number;
  /** Automatic value replaced by a fixed or hand-entered one. */
  @ApiProperty({ type: Number, nullable: true })
  automatic: number | null;
  @ApiProperty({ enum: STEP_UNITS })
  unit: StepUnit;
}

export class ItemParametersDto {
  alloyPricePerGram: number;
  marginPerGram: number;
  lossRate: number;
  rates: ScenarioRatesDto;
  roundingStep: number;
  minProfit: number;
  castingCostPerGram: number;
  castingPricePerGram: number;
  laborRatePerHour: number;
}

/** Money in kopiykas (may be fractional before the final rounding). */
export class ItemResultDto {
  @ApiProperty({ type: [PriceLineDto] })
  lines: PriceLineDto[];
  /** Margin of every part; the profits add up to the business profit. */
  @ApiProperty({ type: [PricePartDto] })
  parts: PricePartDto[];
  /** Margin of every row of stones that the business sells. */
  @ApiProperty({ type: [StoneRowResultDto] })
  stoneRows: StoneRowResultDto[];
  /** How the price was calculated, in order. */
  @ApiProperty({ type: [CalculationStepDto] })
  steps: CalculationStepDto[];
  parameters: ItemParametersDto;
  purchaseWeightGrams: number;
  lossGrams: number;
  costTotal: number;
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
  @ApiProperty({ enum: MARGIN_STATUSES })
  marginStatus: MarginStatus;
  belowMinProfit: boolean;
  prepayment: number;
  remainder: number;
}

export class ModelResultDto {
  /** How the price was calculated, in order. */
  @ApiProperty({ type: [CalculationStepDto] })
  steps: CalculationStepDto[];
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
  @ApiProperty({ enum: MARGIN_STATUSES })
  marginStatus: MarginStatus;
  prepayment: number;
  remainder: number;
}

export const PAYMENT_KEYS = [
  'modelPrepayment',
  'modelRemainder',
  'itemPrepayment',
  'itemRemainder',
] as const;

export class ProjectPaymentDto {
  @ApiProperty({ enum: PAYMENT_KEYS })
  key: (typeof PAYMENT_KEYS)[number];
  amount: number;
}

export class ProjectResultDto {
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
  @ApiProperty({ enum: MARGIN_STATUSES })
  marginStatus: MarginStatus;
  @ApiProperty({ type: [ProjectPaymentDto] })
  payments: ProjectPaymentDto[];
}

export class MetalQuoteDto {
  id: string;
  name: string;
  @ApiProperty({ enum: METAL_FAMILIES })
  family: MetalFamily;
  fineness: number;
  /** Market price of the pure metal, kopiykas per gram; 0 without a rate. */
  purePricePerGram: number;
}

/** Metal a 3D model needs. */
export class VolumeWeightDto {
  volumeCm3: number;
  densityGPerCm3: number;
  /** The density is an estimate from the fineness, not saved for the metal. */
  densityIsDefault: boolean;
  /** Weight of the finished piece. */
  weightGrams: number;
  /** Metal to buy, with the casting and polishing loss. */
  purchaseWeightGrams: number;
}

/** Payment with the customer's metal. Amounts are `null` while a row has no value. */
export class MetalPaymentResultDto extends MetalValuationDto {
  /** Part of the project price the metal covers. */
  @ApiProperty({ type: Number, nullable: true })
  applied: number | null;
  /** Left to pay with money. */
  @ApiProperty({ type: Number, nullable: true })
  remaining: number | null;
  /** Value of the metal above the price. */
  @ApiProperty({ type: Number, nullable: true })
  excess: number | null;
  /** Payments of the project after the metal, which covers the first ones first. */
  @ApiProperty({ type: [ProjectPaymentDto] })
  stages: ProjectPaymentDto[];
  @ApiProperty({ type: [CalculationStepDto] })
  steps: CalculationStepDto[];
}

export class PriceCalculationDto {
  @ApiProperty({ type: MetalQuoteDto, nullable: true })
  metal: MetalQuoteDto | null;
  /** UAH per USD used for wax print tiers. */
  usdRate: number;
  item: ItemResultDto;
  @ApiProperty({ type: ModelResultDto, nullable: true })
  model: ModelResultDto | null;
  project: ProjectResultDto;
  /** `null` without `modelVolumeCm3` or a known density. */
  @ApiProperty({ type: VolumeWeightDto, nullable: true })
  volumeWeight: VolumeWeightDto | null;
  /** `null` without `metalPayments`. */
  @ApiProperty({ type: MetalPaymentResultDto, nullable: true })
  metalPayment: MetalPaymentResultDto | null;
}

/** Unsaved product editor state to price. */
export class ProductPricePreviewRequestDto {
  @ValidateNested()
  @Type(() => ProductPricingDto)
  pricing: ProductPricingDto;

  @IsOptional()
  @IsNumber()
  @Min(0)
  weightGrams: number | null = null;

  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ProductStoneInputDto)
  stones: ProductStoneInputDto[];

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ProductOptionGroupInputDto)
  optionGroups: ProductOptionGroupInputDto[];
}

export class ProductPriceVariantDto {
  @ApiProperty({ nullable: true })
  metalId: string | null;
  @ApiProperty({ nullable: true })
  metalName: string | null;
  /** Index of the value in the metal option group, `null` without one. */
  @ApiProperty({ nullable: true })
  valueIndex: number | null;
  isDefault: boolean;
  weightGrams: number;
  /** Calculated price without hand-priced stones and option surcharges. */
  totalPrice: number;
  /** Part of the price charged through the metal price per gram. */
  metalPrice: number;
  /** Surcharge to store on the metal option value. */
  priceDelta: number;
  result: ItemResultDto;
}

/** Calculated surcharge of a stone choice, by request position. */
export class ProductOptionPriceDto {
  groupIndex: number;
  valueIndex: number;
  priceDelta: number;
  /** Sale of the stones without setting, before tax and the payment fee. */
  stone: StoneMarginDto;
}

export class ProductPricePreviewDto {
  /** Manufacturing price to store on the product. */
  basePrice: number;
  /** Unit price per stone, in the order of the request stones. */
  @ApiProperty({ type: [Number] })
  stoneUnitPrices: number[];
  @ApiProperty({ type: [ProductPriceVariantDto] })
  variants: ProductPriceVariantDto[];
  /** Stone choices with a purchase price or setting type. */
  @ApiProperty({ type: [ProductOptionPriceDto] })
  optionPrices: ProductOptionPriceDto[];
  @ApiProperty({ enum: PLAN_WARNINGS, isArray: true })
  warnings: PlanWarning[];
}
