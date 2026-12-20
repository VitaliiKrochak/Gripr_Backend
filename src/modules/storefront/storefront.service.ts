import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNotNull,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { DATABASE } from '../../integrations/database/database.client';
import type { Database } from '../../integrations/database/database.client';
import {
  collections,
  gemstones,
  metals,
  optionGroups,
  optionValues,
  products,
  productStones,
  productTags,
  tags,
} from '../../integrations/database/database.schema';
import type { Store } from '../../integrations/database/database.schema';
import { qualified } from '../../integrations/database/database.sql';
import { toOffset, toPage } from '../../shared/pagination/pagination';
import type {
  ProductCardDto,
  ProductCardPageDto,
} from '../catalog/dto/product.card.dto';
import {
  isPublished,
  ProductCatalogService,
} from '../catalog/product.catalog.service';
import {
  configureProduct,
  ConfigurationError,
  defaultSelection,
  priceFrom,
} from '../catalog/product.configuration';
import { printContextFor, withPrintPricing } from '../prints/print.context';
import type { PrintPriced } from '../prints/print.context';
import {
  defaultProductOrder,
  isOpenModel,
  positionOrder,
} from '../catalog/product.order';
import {
  loadProductDetails,
  type ProductDetails,
} from '../catalog/products.service';
import { applyStock, readySelections } from '../catalog/product.stock';
import { hasReadyStock, readyChoice } from '../catalog/product.stock.query';
import { STORE_PRODUCT_TYPES } from '../catalog/product.stores';
import { ReferenceDataService } from '../catalog/reference.data.service';
import { rankRecommendations } from './recommendations';
import type {
  ProductCharacteristicsDto,
  QuoteDto,
  QuoteRequestDto,
  StorefrontCollectionDetailsDto,
  StorefrontCollectionDto,
  StorefrontFiltersDto,
  StorefrontHomeDto,
  StorefrontProductDto,
  StorefrontProductQueryDto,
  StorefrontReferenceDto,
} from './storefront.dto';

type PricedDetails = PrintPriced<ProductDetails>;

const HOME_SECTION_SIZE = 8;
const RECOMMENDATION_CANDIDATES = 500;
const isRing = eq(products.type, 'ring');
const publishedCollection = eq(collections.status, 'published');

@Injectable()
export class StorefrontService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly catalog: ProductCatalogService,
    private readonly referenceData: ReferenceDataService,
  ) {}

  async home(store: Store): Promise<StorefrontHomeDto> {
    const inStore = eq(products.store, store);
    const [featuredCollections, hotProducts, newProducts, featuredProducts] =
      await Promise.all([
        this.collections(store, eq(collections.isFeatured, true), 6),
        this.catalog.cards({
          where: and(inStore, eq(products.isHot, true)),
          limit: HOME_SECTION_SIZE,
        }),
        this.catalog.cards({
          where: and(inStore, eq(products.isNew, true)),
          orderBy: [sql`${products.publishedAt} desc nulls last`],
          limit: HOME_SECTION_SIZE,
        }),
        this.catalog.cards({
          where: and(inStore, eq(products.isFeatured, true)),
          limit: HOME_SECTION_SIZE,
        }),
      ]);

    return { featuredCollections, hotProducts, newProducts, featuredProducts };
  }

  async listProducts(
    query: StorefrontProductQueryDto,
  ): Promise<ProductCardPageDto> {
    const where = this.productFilters(query);
    const [items, total] = await Promise.all([
      this.catalog.cards({
        where,
        orderBy: this.productOrder(query.sort),
        limit: query.pageSize,
        offset: toOffset(query),
      }),
      this.catalog.count(where),
    ]);

    return toPage(items, total, query);
  }

  async getProduct(slug: string, store: Store): Promise<StorefrontProductDto> {
    return this.toStorefrontProduct(await this.findProduct(slug, store));
  }

  quote(slug: string, store: Store, dto: QuoteRequestDto): Promise<QuoteDto> {
    return this.findProduct(slug, store).then((product) =>
      this.price(product, dto),
    );
  }

  /** Storefront view of a product in any status, for administrators. */
  async previewProduct(id: string): Promise<StorefrontProductDto> {
    return this.toStorefrontProduct(await this.findAnyProduct(id));
  }

  previewQuote(id: string, dto: QuoteRequestDto): Promise<QuoteDto> {
    return this.findAnyProduct(id).then((product) => this.price(product, dto));
  }

  async reference(): Promise<StorefrontReferenceDto> {
    const [metalList, gemstoneList, finishingOptions] = await Promise.all([
      this.referenceData.listMetals(true),
      this.referenceData.listGemstones(true),
      this.referenceData.listFinishingOptions(true),
    ]);

    return {
      metals: metalList,
      gemstones: gemstoneList,
      finishingOptions,
    };
  }

  private price(product: PricedDetails, dto: QuoteRequestDto): QuoteDto {
    try {
      return quoteOf(
        this.availableOnly(product),
        dto.optionValueIds,
        dto.engravingText,
      );
    } catch (error) {
      if (error instanceof ConfigurationError) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }
  }

  async recommendations(
    slug: string,
    store: Store,
    limit: number,
  ): Promise<ProductCardDto[]> {
    const product = await this.findProduct(slug, store);
    const candidates = await this.db
      .select({
        id: products.id,
        collectionId: products.collectionId,
        type: products.type,
        isHot: products.isHot,
        tagIds: sql<
          string[]
        >`coalesce((select array_agg(${qualified(productTags.tagId)}) from ${productTags} where ${qualified(productTags.productId)} = ${qualified(products.id)}), '{}')`,
        isOpenModel,
      })
      .from(products)
      .where(and(isPublished, eq(products.store, store)))
      .orderBy(...defaultProductOrder())
      .limit(RECOMMENDATION_CANDIDATES);

    const ids = rankRecommendations(
      {
        id: product.id,
        collectionId: product.collectionId,
        type: product.type,
        isHot: product.isHot,
        tagIds: product.tags.map((tag) => tag.id),
      },
      candidates,
      limit,
    );

    return this.catalog.cardsByIds(ids);
  }

  listCollections(store: Store): Promise<StorefrontCollectionDto[]> {
    return this.collections(store, undefined, 100);
  }

  async getCollection(
    slug: string,
    store: Store,
  ): Promise<StorefrontCollectionDetailsDto> {
    const [collection] = await this.collections(
      store,
      eq(collections.slug, slug),
      1,
    );

    if (!collection) {
      throw new NotFoundException('Collection not found');
    }

    const items = await this.catalog.cards({
      where: eq(products.collectionId, collection.id),
      orderBy: [asc(products.collectionSortOrder), ...defaultProductOrder()],
      exactOrder: true,
      limit: 200,
    });
    const setPrice = collection.isSet
      ? items.reduce((sum, item) => sum + item.priceFrom, 0)
      : null;

    return {
      ...collection,
      products: items,
      setPrice,
      setPriceDiscounted:
        setPrice === null
          ? null
          : setPrice -
            items.reduce(
              (sum, item) =>
                sum +
                Math.round(
                  (item.priceFrom * collection.setDiscountPercent) / 100,
                ),
              0,
            ),
    };
  }

  /** Only values that find at least one product with `productFilters`. */
  async filters(store: Store): Promise<StorefrontFiltersDto> {
    const inStore = and(isPublished, eq(products.store, store));
    const offered = <C extends AnyPgColumn>(column: C) =>
      this.db
        .select({ id: column })
        .from(optionValues)
        .innerJoin(optionGroups, eq(optionGroups.id, optionValues.groupId))
        .innerJoin(products, eq(products.id, optionGroups.productId))
        .where(and(inStore, eq(optionValues.isAvailable, true)));
    const [
      tagList,
      metalList,
      gemstoneList,
      collectionList,
      [range],
      types,
      sizes,
    ] = await Promise.all([
      this.referenceData.listTags(
        store,
        inArray(
          tags.id,
          this.db
            .select({ id: productTags.tagId })
            .from(productTags)
            .innerJoin(products, eq(products.id, productTags.productId))
            .where(inStore),
        ),
      ),
      this.referenceData.listMetals(
        true,
        inArray(metals.id, offered(optionValues.metalId)),
      ),
      this.referenceData.listGemstones(
        true,
        or(
          inArray(gemstones.id, offered(optionValues.gemstoneId)),
          inArray(
            gemstones.id,
            this.db
              .select({ id: productStones.gemstoneId })
              .from(productStones)
              .innerJoin(products, eq(products.id, productStones.productId))
              .where(inStore),
          ),
        ),
      ),
      this.db
        .select({
          slug: collections.slug,
          name: collections.name,
          isSet: collections.isSet,
          setDiscountPercent: collections.setDiscountPercent,
        })
        .from(collections)
        .where(
          and(
            publishedCollection,
            eq(collections.store, store),
            inArray(
              collections.id,
              this.db
                .select({ id: products.collectionId })
                .from(products)
                .where(inStore),
            ),
          ),
        )
        .orderBy(asc(collections.sortOrder), asc(collections.name)),
      this.db
        .select({
          min: sql<number>`coalesce(min(${products.priceFrom}), 0)::int`,
          max: sql<number>`coalesce(max(${products.priceFrom}), 0)::int`,
        })
        .from(products)
        .where(inStore),
      this.db
        .selectDistinct({ type: products.type })
        .from(products)
        .where(inStore),
      this.db
        .selectDistinct({ size: optionValues.sizeValue })
        .from(optionValues)
        .innerJoin(optionGroups, eq(optionGroups.id, optionValues.groupId))
        .innerJoin(products, eq(products.id, optionGroups.productId))
        .where(
          and(
            inStore,
            isRing,
            eq(optionGroups.kind, 'size'),
            eq(optionValues.isAvailable, true),
            isNotNull(optionValues.sizeValue),
          ),
        )
        .orderBy(asc(optionValues.sizeValue)),
    ]);
    const present = new Set(types.map((row) => row.type));

    return {
      types: STORE_PRODUCT_TYPES[store].filter((type) => present.has(type)),
      tags: tagList,
      metals: metalList,
      gemstones: gemstoneList,
      collections: collectionList,
      priceRange: range,
      ringSizes: sizes.map((row) => row.size!),
    };
  }

  private async findProduct(
    slug: string,
    store: Store,
  ): Promise<PricedDetails> {
    const product = await this.catalog.findDetailsBySlug(slug);

    if (!product || product.store !== store) {
      throw new NotFoundException('Product not found');
    }

    return this.withPrices(product);
  }

  private async findAnyProduct(id: string): Promise<PricedDetails> {
    const product = await loadProductDetails(this.db, eq(products.id, id));

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return this.withPrices(product);
  }

  private async withPrices(product: ProductDetails): Promise<PricedDetails> {
    return withPrintPricing(product, await printContextFor(this.db, [product]));
  }

  private characteristics(
    product: ProductDetails,
    defaultQuote: QuoteDto | null,
  ): ProductCharacteristicsDto {
    const metalsById = new Map<
      string,
      ProductCharacteristicsDto['metals'][0]
    >();
    const coatings = new Set<string>();

    for (const group of product.optionGroups) {
      for (const value of group.values) {
        if (value.metal) metalsById.set(value.metal.id, value.metal);
        if (group.kind === 'coating') {
          coatings.add(value.finishing?.name ?? value.label);
        }
      }
    }

    return {
      metals: [...metalsById.values()],
      weightGrams: defaultQuote?.breakdown.weightGrams ?? product.weightGrams,
      widthMm: product.widthMm,
      heightMm: product.heightMm,
      stones: product.stones.map((stone) => ({
        name: stone.gemstone.name,
        variation: stone.variation,
        sizeMm: stone.sizeMm,
        carat: stone.carat,
        quantity: stone.quantity,
      })),
      stoneCount: product.stones.reduce(
        (sum, stone) => sum + stone.quantity,
        0,
      ),
      coatings: [...coatings],
    };
  }

  /** Hides unavailable values so customers cannot select them. */
  private availableOnly(product: PricedDetails): PricedDetails {
    return {
      ...product,
      optionGroups: product.optionGroups.map((group) => ({
        ...group,
        values: group.values.filter((value) => value.isAvailable),
      })),
    };
  }

  private toStorefrontProduct(details: PricedDetails): StorefrontProductDto {
    const product = this.availableOnly(details);
    const perSelection = product.selectionPrice !== undefined;
    const ready = readySelections(product);
    let defaultQuote: QuoteDto | null = null;

    try {
      defaultQuote = quoteOf(product, defaultSelection(product));
    } catch {
      defaultQuote = null;
    }

    const collection =
      product.collection?.status === 'published' ? product.collection : null;

    return {
      id: product.id,
      store: product.store,
      slug: product.slug,
      name: product.name,
      type: product.type,
      shortDescription: product.shortDescription,
      description: product.description,
      specifications: product.specifications,
      characteristics: this.characteristics(product, defaultQuote),
      availability: product.availability,
      inStock: ready.length > 0,
      readySelections: ready,
      isHot: product.isHot,
      isNew: product.isNew,
      isFeatured: product.isFeatured,
      basePrice: perSelection ? 0 : product.basePrice,
      priceFrom: perSelection
        ? priceFrom(product)
        : (defaultQuote?.unitPrice ?? product.priceFrom),
      pricedPerSelection: perSelection,
      productionDaysMin: product.productionDaysMin,
      productionDaysMax: product.productionDaysMax,
      seoTitle: product.seoTitle,
      seoDescription: product.seoDescription,
      collection: collection && {
        slug: collection.slug,
        name: collection.name,
        isSet: collection.isSet,
        setDiscountPercent: collection.setDiscountPercent,
      },
      tags: product.tags,
      images: product.images.map((image) => ({
        id: image.id,
        url: image.url,
        alt: image.alt,
        width: image.width,
        height: image.height,
        optionValueId: image.optionValueId,
      })),
      optionGroups: product.optionGroups
        .filter((group) => group.values.length)
        .map((group) => ({
          id: group.id,
          kind: group.kind,
          name: group.name,
          isRequired: group.isRequired,
          values: group.values.map((value) => ({
            id: value.id,
            label: value.label,
            metal: value.metal,
            gemstone: value.gemstone,
            finishing: value.finishing,
            stoneCarat: value.stoneCarat,
            stoneSizeMm: value.stoneSizeMm,
            sizeValue: value.sizeValue,
            heightMm: value.heightMm,
            scaleFactor: value.scaleFactor,
            resin: value.resin && {
              id: value.resin.id,
              code: value.resin.code,
              name: value.resin.name,
              kind: value.resin.kind,
              colour: value.resin.colour,
              description: value.resin.description,
              isDefault: value.resin.isDefault,
            },
            printFinish: value.printFinish,
            priceDelta: perSelection ? 0 : value.priceDelta,
            productionDaysDelta: value.productionDaysDelta,
            isDefault: value.isDefault,
          })),
        })),
      defaultQuote,
      designCredit: product.designCredit,
    };
  }

  private collections(
    store: Store,
    where: SQL | undefined,
    limit: number,
  ): Promise<Array<StorefrontCollectionDto & { id: string }>> {
    return this.db
      .select({
        id: collections.id,
        slug: collections.slug,
        name: collections.name,
        subtitle: collections.subtitle,
        description: collections.description,
        coverImage: collections.coverImage,
        gallery: collections.gallery,
        isFeatured: collections.isFeatured,
        isSet: collections.isSet,
        setDiscountPercent: collections.setDiscountPercent,
        seoTitle: collections.seoTitle,
        seoDescription: collections.seoDescription,
        productCount: sql<number>`(select count(*)::int from ${products} where ${qualified(products.collectionId)} = ${qualified(collections.id)} and ${qualified(products.status)} = 'published')`,
      })
      .from(collections)
      .where(and(publishedCollection, eq(collections.store, store), where))
      .orderBy(asc(collections.sortOrder), asc(collections.name))
      .limit(limit);
  }

  private productFilters(query: StorefrontProductQueryDto): SQL | undefined {
    const conditions: SQL[] = [eq(products.store, query.store)];

    if (query.collection) {
      conditions.push(
        inArray(
          products.collectionId,
          this.db
            .select({ id: collections.id })
            .from(collections)
            .where(
              and(
                eq(collections.slug, query.collection),
                eq(collections.store, query.store),
                publishedCollection,
              ),
            ),
        ),
      );
    }

    if (query.tags?.length) {
      conditions.push(
        exists(
          this.db
            .select({ one: sql`1` })
            .from(productTags)
            .innerJoin(tags, eq(tags.id, productTags.tagId))
            .where(
              and(
                eq(productTags.productId, products.id),
                inArray(tags.slug, query.tags),
              ),
            ),
        ),
      );
    }

    if (query.metals?.length) {
      conditions.push(
        this.hasOption(
          and(
            eq(metals.id, optionValues.metalId),
            inArray(metals.code, query.metals),
          )!,
          metals,
        ),
      );
    }

    if (query.gemstones?.length) {
      conditions.push(
        or(
          this.hasOption(
            and(
              eq(gemstones.id, optionValues.gemstoneId),
              inArray(gemstones.code, query.gemstones),
            )!,
            gemstones,
          ),
          this.hasFixedStone(query.gemstones),
        )!,
      );
    }

    if (query.ringSizes?.length) {
      conditions.push(isRing, this.hasRingSize(query.ringSizes));
    }

    if (query.type) conditions.push(eq(products.type, query.type));
    if (query.priceMin !== undefined) {
      conditions.push(gte(products.priceFrom, query.priceMin));
    }
    if (query.priceMax !== undefined) {
      conditions.push(lte(products.priceFrom, query.priceMax));
    }
    if (query.inStock) {
      conditions.push(this.readyFor(query));
    }
    if (query.hot) conditions.push(eq(products.isHot, true));
    if (query.new) conditions.push(eq(products.isNew, true));
    if (query.q) {
      const pattern = `%${query.q.trim()}%`;
      conditions.push(
        or(
          ilike(products.name, pattern),
          ilike(products.shortDescription, pattern),
        )!,
      );
    }

    return and(...conditions);
  }

  /**
   * Sizes are compared as `real`, the column type: 16.3 as a double is not
   * equal to the stored 16.3.
   */
  private hasRingSize(sizes: number[]): SQL {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(optionValues)
        .innerJoin(optionGroups, eq(optionGroups.id, optionValues.groupId))
        .where(
          and(
            eq(optionGroups.productId, products.id),
            eq(optionGroups.kind, 'size'),
            eq(optionValues.isAvailable, true),
            sql`${optionValues.sizeValue} in (${sql.join(
              sizes.map((size) => sql`${size}::real`),
              sql`, `,
            )})`,
          ),
        ),
    );
  }

  /** One ready piece that has every chosen size, metal, and stone. */
  private readyFor(query: StorefrontProductQueryDto): SQL {
    const choices: SQL[] = [];

    if (query.ringSizes?.length) {
      choices.push(readyChoice.ringSizes(query.ringSizes));
    }
    if (query.metals?.length) choices.push(readyChoice.metals(query.metals));
    if (query.gemstones?.length) {
      choices.push(
        or(
          readyChoice.gemstones(query.gemstones),
          this.hasFixedStone(query.gemstones),
        )!,
      );
    }

    return hasReadyStock(...choices);
  }

  private hasFixedStone(codes: string[]): SQL {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(productStones)
        .innerJoin(gemstones, eq(gemstones.id, productStones.gemstoneId))
        .where(
          and(
            eq(productStones.productId, products.id),
            inArray(gemstones.code, codes),
          ),
        ),
    );
  }

  private hasOption(
    joinCondition: SQL,
    table: typeof metals | typeof gemstones,
  ): SQL {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(optionValues)
        .innerJoin(optionGroups, eq(optionGroups.id, optionValues.groupId))
        .innerJoin(table, joinCondition)
        .where(
          and(
            eq(optionGroups.productId, products.id),
            eq(optionValues.isAvailable, true),
          ),
        ),
    );
  }

  private productOrder(sort: StorefrontProductQueryDto['sort']): SQL[] {
    switch (sort) {
      case 'newest':
        return [sql`${products.publishedAt} desc nulls last`];
      case 'price_asc':
        return [sql`${products.priceFrom} asc`];
      case 'price_desc':
        return [sql`${products.priceFrom} desc`];
      default:
        return [sql`${products.isFeatured} desc`, ...positionOrder()];
    }
  }
}

/** Price of a selection, and whether a ready piece of it exists. */
function quoteOf(
  product: PricedDetails,
  optionValueIds: string[],
  engravingText?: string | null,
): QuoteDto {
  const configuration = configureProduct(
    product,
    optionValueIds,
    engravingText,
  );
  const { fromStock, canOrder, productionDaysMin, productionDaysMax } =
    applyStock(product, configuration);

  return {
    ...configuration,
    productionDaysMin,
    productionDaysMax,
    fromStock,
    canOrder,
  };
}
