import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import {
  OPTION_GROUP_KINDS,
  PRODUCT_AVAILABILITIES,
  PRODUCT_TYPES,
  STORES,
} from '../../integrations/database/database.schema';
import type {
  OptionGroupKind,
  ProductAvailability,
  ProductType,
  Store,
} from '../../integrations/database/database.schema';
import { StorePageQueryDto } from '../../shared/store/store.query.dto';
import { ImageDto } from '../catalog/dto/collection.dto';
import { ProductCardDto } from '../catalog/dto/product.card.dto';
import { ProductSpecificationDto } from '../catalog/dto/product.dto';
import {
  FinishingOptionDto,
  GemstoneDto,
  MetalDto,
  TagDto,
} from '../catalog/dto/reference.dto';
import { DesignCreditDto } from '../designs/dto/design.credit.dto';
import { StorefrontResinDto } from '../prints/dto/resin.dto';
import { PRINT_FINISHES } from '../prints/print.settings';
import type { PrintFinish } from '../prints/print.settings';

export const PRODUCT_SORTS = [
  'featured',
  'newest',
  'price_asc',
  'price_desc',
] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

const toArray = ({ value }: { value: unknown }) =>
  typeof value === 'string'
    ? value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : value;

const toNumbers = (params: { value: unknown }) => {
  const items = toArray(params);
  return Array.isArray(items) ? items.map(Number) : items;
};

const toBoolean = ({ value }: { value: unknown }) =>
  value === undefined ? undefined : value === true || value === 'true';

export class StorefrontProductQueryDto extends StorePageQueryDto {
  /** Collection slug. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  collection?: string;

  /** Tag slugs; comma-separated or repeated. Matches any of them. */
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  tags?: string[];

  @ApiProperty({ enum: PRODUCT_TYPES, required: false })
  @IsOptional()
  @IsIn(PRODUCT_TYPES)
  type?: ProductType;

  /** Metal codes; comma-separated or repeated. */
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  metals?: string[];

  /** Gemstone codes; comma-separated or repeated. */
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  gemstones?: string[];

  /**
   * Ring sizes; comma-separated or repeated. Finds only rings that offer any
   * of them.
   */
  @IsOptional()
  @Transform(toNumbers)
  @IsArray()
  @ArrayMaxSize(20)
  @IsNumber({}, { each: true })
  ringSizes?: number[];

  /** Minimum "price from", in kopiykas. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  priceMin?: number;

  /** Maximum "price from", in kopiykas. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  priceMax?: number;

  /**
   * `true` returns only products with a ready piece. Combined with
   * `ringSizes`, `metals`, or `gemstones`, one ready piece must match all.
   */
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  inStock?: boolean;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  hot?: boolean;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  new?: boolean;

  /** Searches product names and short descriptions. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiProperty({ enum: PRODUCT_SORTS, required: false, default: 'featured' })
  @IsOptional()
  @IsIn(PRODUCT_SORTS)
  sort?: ProductSort;
}

export class QuoteRequestDto {
  /** Selected option value ids; required groups default when omitted. */
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  optionValueIds: string[];

  @IsOptional()
  @IsString()
  @MaxLength(100)
  engravingText?: string;
}

export class SelectedOptionDto {
  groupId: string;
  groupName: string;
  @ApiProperty({ enum: OPTION_GROUP_KINDS })
  kind: string;
  valueId: string;
  label: string;
  priceDelta: number;
}

/** Parts of the unit price, in kopiykas. */
export class PriceBreakdownDto {
  /** Manufacturing work; the whole price of a product priced per selection. */
  manufacturing: number;
  /** Metal by weight at the current price per gram. */
  metal: number;
  /** Fixed stones of the piece. */
  stones: number;
  /** Surcharges of the selected options. */
  options: number;
  /** Approximate metal weight of this configuration. */
  weightGrams: number | null;
}

export class QuoteDto {
  /** Price of one piece in this configuration, in kopiykas. */
  unitPrice: number;
  breakdown: PriceBreakdownDto;
  productionDaysMin: number;
  productionDaysMax: number;
  /** Effective selection including defaults. */
  optionValueIds: string[];
  selectedOptions: SelectedOptionDto[];
  engravingText: string | null;
  /** A ready piece of this choice exists; it ships without production. */
  fromStock: boolean;
  /** `false` when the product is sold only ready and this choice is not. */
  canOrder: boolean;
}

export class StorefrontOptionValueDto {
  id: string;
  label: string;
  metal: MetalDto | null;
  gemstone: GemstoneDto | null;
  finishing: FinishingOptionDto | null;
  stoneCarat: number | null;
  stoneSizeMm: number | null;
  /** Ring size or length in cm, depending on the product type. */
  sizeValue: number | null;
  /** Lab `scale`: finished height in mm, or a factor of the reference model. */
  heightMm: number | null;
  scaleFactor: number | null;
  /** Lab `resin`: the resin printed with. */
  @ApiProperty({ type: StorefrontResinDto, nullable: true })
  resin: StorefrontResinDto | null;
  /** Lab `finish`. */
  @ApiProperty({ enum: PRINT_FINISHES, nullable: true })
  printFinish: PrintFinish | null;
  /** Surcharge; 0 when the product is priced per selection (use quotes). */
  priceDelta: number;
  productionDaysDelta: number;
  isDefault: boolean;
}

export class CharacteristicStoneDto {
  name: string;
  variation: string | null;
  sizeMm: number | null;
  carat: number | null;
  quantity: number;
}

/** Characteristics generated from structured product data. */
export class ProductCharacteristicsDto {
  /** Metals the piece is offered in, with purity and colour. */
  metals: MetalDto[];
  /** Approximate metal weight of the default configuration. */
  weightGrams: number | null;
  widthMm: number | null;
  heightMm: number | null;
  stones: CharacteristicStoneDto[];
  /** Total number of fixed stones. */
  stoneCount: number;
  /** Coatings available for the piece. */
  coatings: string[];
}

export class StorefrontOptionGroupDto {
  id: string;
  @ApiProperty({ enum: OPTION_GROUP_KINDS })
  kind: OptionGroupKind;
  name: string;
  isRequired: boolean;
  values: StorefrontOptionValueDto[];
}

export class StorefrontImageDto {
  id: string;
  url: string;
  alt: string | null;
  /** Pixels of the original; `null` when unknown, then assume 4:5. */
  width: number | null;
  height: number | null;
  /** When set, show the image only for this selected option value. */
  optionValueId: string | null;
}

export class StorefrontCollectionSummaryDto {
  slug: string;
  name: string;
  isSet: boolean;
  setDiscountPercent: number;
}

export class StorefrontProductDto {
  id: string;
  slug: string;
  name: string;
  @ApiProperty({ enum: STORES })
  store: Store;
  @ApiProperty({ enum: PRODUCT_TYPES })
  type: ProductType;
  shortDescription: string | null;
  description: string | null;
  /** Additional characteristics entered manually. */
  specifications: ProductSpecificationDto[];
  characteristics: ProductCharacteristicsDto;
  @ApiProperty({ enum: PRODUCT_AVAILABILITIES })
  availability: ProductAvailability;
  /** At least one choice is ready, see `readySelections`. */
  inStock: boolean;
  /**
   * Value ids of every ready choice, engraving left out; `[[]]` for a ready
   * product without options.
   */
  @ApiProperty({
    type: 'array',
    items: { type: 'array', items: { type: 'string', format: 'uuid' } },
  })
  readySelections: string[][];
  isHot: boolean;
  isNew: boolean;
  isFeatured: boolean;
  /** Manufacturing price; 0 when the product is priced per selection. */
  basePrice: number;
  /**
   * Price of the default configuration, or of the cheapest one when the
   * product is priced per selection.
   */
  priceFrom: number;
  /**
   * Lab prints priced by the print calculator: option surcharges do not add
   * up, so request a quote for every selection.
   */
  pricedPerSelection: boolean;
  productionDaysMin: number;
  productionDaysMax: number;
  seoTitle: string | null;
  seoDescription: string | null;
  collection: StorefrontCollectionSummaryDto | null;
  tags: TagDto[];
  images: StorefrontImageDto[];
  optionGroups: StorefrontOptionGroupDto[];
  /** Price and timing of the default configuration, if it is valid. */
  defaultQuote: QuoteDto | null;
  /** Public license and author credit for products made from open designs. */
  @ApiProperty({ type: DesignCreditDto, nullable: true })
  designCredit: DesignCreditDto | null;
}

export class StorefrontCollectionDto {
  id: string;
  slug: string;
  name: string;
  subtitle: string | null;
  description: string | null;
  coverImage: ImageDto | null;
  gallery: ImageDto[];
  isFeatured: boolean;
  isSet: boolean;
  setDiscountPercent: number;
  seoTitle: string | null;
  seoDescription: string | null;
  productCount: number;
}

export class StorefrontCollectionDetailsDto extends StorefrontCollectionDto {
  products: ProductCardDto[];
  /** Sum of "price from" of all pieces, for sets. */
  setPrice: number | null;
  /** `setPrice` after the set discount. */
  setPriceDiscounted: number | null;
}

export class StorefrontHomeDto {
  featuredCollections: StorefrontCollectionDto[];
  hotProducts: ProductCardDto[];
  newProducts: ProductCardDto[];
  featuredProducts: ProductCardDto[];
}

export class PriceRangeDto {
  min: number;
  max: number;
}

export class StorefrontFiltersDto {
  @ApiProperty({ enum: PRODUCT_TYPES, isArray: true })
  types: ProductType[];
  tags: TagDto[];
  metals: MetalDto[];
  gemstones: GemstoneDto[];
  collections: StorefrontCollectionSummaryDto[];
  priceRange: PriceRangeDto;
  /** Sizes that published rings offer, ascending; empty for Gripr Lab. */
  ringSizes: number[];
}

/** Active reference data for the custom request form. */
export class StorefrontReferenceDto {
  metals: MetalDto[];
  gemstones: GemstoneDto[];
  /** Engraving, coating, and processing operations. */
  finishingOptions: FinishingOptionDto[];
}
