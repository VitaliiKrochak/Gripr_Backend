import type {
  ProductAvailability,
  SelectedOption,
} from '../../integrations/database/database.schema';
import type {
  ConfigurableGroup,
  ConfigurableProduct,
  Configuration,
} from './product.configuration';

export interface StockRow {
  id: string;
  /** Sorted ids of the chosen values, without engraving. */
  optionValueIds: string[];
  quantity: number;
}

export interface StockedProduct extends ConfigurableProduct {
  availability: ProductAvailability;
  stock: StockRow[];
}

export interface StockDecision {
  /** The whole quantity is taken from ready pieces. */
  fromStock: boolean;
  /** The row to take them from; `null` unless `fromStock`. */
  stockId: string | null;
  /** Ready pieces of this choice that are still free. */
  available: number;
  /** `false` when the product is sold only ready and this choice is not. */
  canOrder: boolean;
  productionDaysMin: number;
  productionDaysMax: number;
}

/** Value ids in the form stock rows are stored in. */
export function normalizeValueIds(ids: string[]): string[] {
  return ids.map((id) => id.toLowerCase()).sort();
}

/**
 * The choice a ready piece is stored under: every selected value except
 * engraving, which is added to a ready piece later.
 */
export function stockValueIds(
  selectedOptions: Array<Pick<SelectedOption, 'kind' | 'valueId'>>,
): string[] {
  return normalizeValueIds(
    selectedOptions
      .filter((option) => option.kind !== 'engraving')
      .map((option) => option.valueId),
  );
}

export function findStock(
  product: Pick<StockedProduct, 'stock'>,
  selectedOptions: SelectedOption[],
): StockRow | null {
  const key = stockValueIds(selectedOptions).join();

  return product.stock.find((row) => row.optionValueIds.join() === key) ?? null;
}

/**
 * Decides whether `quantity` pieces come from stock. `reserved` holds pieces
 * already given to other lines of the same cart, by row id. A ready piece
 * needs no production time besides engraving.
 */
export function applyStock(
  product: StockedProduct,
  configuration: Configuration,
  quantity = 1,
  reserved: ReadonlyMap<string, number> = new Map(),
): StockDecision {
  const row = findStock(product, configuration.selectedOptions);
  const available = row
    ? Math.max(0, row.quantity - (reserved.get(row.id) ?? 0))
    : 0;

  if (!row || available < quantity) {
    return {
      fromStock: false,
      stockId: null,
      available,
      canOrder: product.availability === 'made_to_order',
      productionDaysMin: configuration.productionDaysMin,
      productionDaysMax: configuration.productionDaysMax,
    };
  }

  const days = engravingDays(product, configuration.selectedOptions);

  return {
    fromStock: true,
    stockId: row.id,
    available,
    canOrder: true,
    productionDaysMin: days,
    productionDaysMax: days,
  };
}

function engravingDays(
  product: ConfigurableProduct,
  selectedOptions: SelectedOption[],
): number {
  const engraved = new Set(
    selectedOptions
      .filter((option) => option.kind === 'engraving')
      .map((option) => option.valueId),
  );
  const days = product.optionGroups
    .flatMap((group) => group.values)
    .filter((value) => engraved.has(value.id))
    .reduce((sum, value) => sum + value.productionDaysDelta, 0);

  return Math.max(0, days);
}

/**
 * Choices with ready pieces that customers can select now. The SQL twin for
 * lists is `hasReadyStock`.
 */
export function readySelections(
  product: Pick<StockedProduct, 'stock' | 'optionGroups'>,
): string[][] {
  const available = new Set(
    product.optionGroups.flatMap((group) =>
      group.values
        .filter((value) => value.isAvailable)
        .map((value) => value.id),
    ),
  );

  return product.stock
    .filter(
      (row) =>
        row.quantity > 0 && row.optionValueIds.every((id) => available.has(id)),
    )
    .map((row) => row.optionValueIds);
}

type StockGroup = Pick<ConfigurableGroup, 'name' | 'kind' | 'isRequired'> & {
  values: Array<{ id: string }>;
};

/** Why a stock row does not fit the options of its product, or `null`. */
export function stockSelectionError(
  groups: StockGroup[],
  optionValueIds: string[],
): string | null {
  const left = new Set(optionValueIds);

  if (left.size !== optionValueIds.length) {
    return 'A ready piece lists an option twice';
  }

  for (const group of groups) {
    const chosen = group.values.filter((value) => left.delete(value.id));

    if (group.kind === 'engraving') {
      if (chosen.length) {
        return 'Ready pieces are stored without engraving';
      }
      continue;
    }

    if (chosen.length > 1) {
      return `A ready piece has more than one option of "${group.name}"`;
    }

    if (!chosen.length && group.isRequired) {
      return `A ready piece needs an option of "${group.name}"`;
    }
  }

  return left.size
    ? 'A ready piece uses an option that does not belong to this product'
    : null;
}
