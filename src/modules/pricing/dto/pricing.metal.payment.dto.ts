import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { METAL_FAMILIES } from '../../../integrations/database/database.schema';
import type { MetalFamily } from '../../../integrations/database/database.schema';

/** Largest amount an `integer` column stores. */
const MAX_AMOUNT = 2_000_000_000;

/** Metal a customer gives instead of money, weighed and tested by staff. */
export class MetalPaymentRowDto {
  @ApiProperty({ enum: METAL_FAMILIES })
  @IsIn(METAL_FAMILIES)
  family: MetalFamily;

  /** Parts per thousand; old alloys such as 583 are accepted. */
  @IsNumber()
  @Min(1)
  @Max(1000)
  fineness: number;

  @IsNumber()
  @Min(0.01)
  @Max(10_000)
  weightGrams: number;

  /**
   * Hand-entered value of the row in kopiykas; `null` uses the market price.
   * Required for metals without a market rate.
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  manualValue: number | null = null;
}

export class ValueMetalDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => MetalPaymentRowDto)
  rows: MetalPaymentRowDto[];
}

/** Money in kopiykas. */
export class ValuedMetalRowDto {
  @ApiProperty({ enum: METAL_FAMILIES })
  family: MetalFamily;
  fineness: number;
  weightGrams: number;
  @ApiProperty({ type: Number, nullable: true })
  manualValue: number | null;
  /** Pure metal in the row. */
  pureGrams: number;
  /** 0 without a market rate. */
  purePricePerGram: number;
  /** Value at the market price; `null` without a market rate. */
  @ApiProperty({ type: Number, nullable: true })
  marketValue: number | null;
  /** Market value after the deduction. */
  @ApiProperty({ type: Number, nullable: true })
  automaticValue: number | null;
  /** Value to credit; `null` needs a hand-entered one. */
  @ApiProperty({ type: Number, nullable: true })
  value: number | null;
}

export class MetalValuationDto {
  @ApiProperty({ type: [ValuedMetalRowDto] })
  rows: ValuedMetalRowDto[];
  /** Kept from the market value for refining and risk, fraction. */
  deduction: number;
  /** Sum of the values; `null` while a row has none. */
  @ApiProperty({ type: Number, nullable: true })
  total: number | null;
}
