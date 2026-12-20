import {
  applySetDiscounts,
  combineProductionDays,
  Configuration,
  configureProduct,
  ConfigurationError,
  ProductSet,
} from '../catalog/product.configuration';
import { applyStock } from '../catalog/product.stock';
import type { StockedProduct } from '../catalog/product.stock';

export interface CartLineInput {
  id: string;
  productId: string;
  optionValueIds: string[];
  engravingText: string | null;
  quantity: number;
}

export interface CartProduct extends StockedProduct {
  id: string;
}

export interface PricedCartLine<P extends CartProduct = CartProduct> {
  input: CartLineInput;
  product: P | null;
  configuration: Configuration | null;
  unavailableReason: string | null;
  fromStock: boolean;
  /** Stock row of a line taken from ready pieces. */
  stockId: string | null;
  unitPrice: number;
  discount: number;
  lineTotal: number;
}

export interface PricedCart<P extends CartProduct = CartProduct> {
  lines: PricedCartLine<P>[];
  subtotal: number;
  discount: number;
  total: number;
  productionDaysMin: number;
  productionDaysMax: number;
  hasUnavailableItems: boolean;
}

/**
 * Prices cart lines against the current catalog. Lines that can no longer be
 * bought stay in the result with `unavailableReason` and are excluded from
 * totals. Ready pieces go to the lines in the given order; a line is never
 * split between stock and production.
 */
export function priceCart<P extends CartProduct>(
  inputs: CartLineInput[],
  products: Map<string, P>,
  sets: ProductSet[],
): PricedCart<P> {
  const reserved = new Map<string, number>();

  const lines = inputs.map((input): PricedCartLine<P> => {
    const product = products.get(input.productId) ?? null;
    const base = {
      input,
      product,
      configuration: null,
      fromStock: false,
      stockId: null,
      unitPrice: 0,
      discount: 0,
      lineTotal: 0,
    };

    if (!product) {
      return { ...base, unavailableReason: 'Product is no longer available' };
    }

    try {
      const configuration = configureProduct(
        product,
        input.optionValueIds,
        input.engravingText,
      );

      const stock = applyStock(
        product,
        configuration,
        input.quantity,
        reserved,
      );

      if (!stock.canOrder) {
        return {
          ...base,
          unavailableReason: stock.available
            ? `Only ${stock.available} left in stock`
            : 'This choice is out of stock',
        };
      }

      if (stock.stockId) {
        reserved.set(
          stock.stockId,
          (reserved.get(stock.stockId) ?? 0) + input.quantity,
        );
      }

      return {
        ...base,
        configuration: {
          ...configuration,
          productionDaysMin: stock.productionDaysMin,
          productionDaysMax: stock.productionDaysMax,
        },
        fromStock: stock.fromStock,
        stockId: stock.stockId,
        unavailableReason: null,
        unitPrice: configuration.unitPrice,
      };
    } catch (error) {
      if (error instanceof ConfigurationError) {
        return { ...base, unavailableReason: error.message };
      }

      throw error;
    }
  });

  const available = lines.filter((line) => line.configuration);
  const discounts = applySetDiscounts(
    available.map((line) => ({
      key: line.input.id,
      productId: line.input.productId,
      unitPrice: line.unitPrice,
      quantity: line.input.quantity,
    })),
    sets,
  );

  for (const line of available) {
    line.discount = discounts.get(line.input.id) ?? 0;
    line.lineTotal = line.unitPrice * line.input.quantity - line.discount;
  }

  const subtotal = available.reduce(
    (sum, line) => sum + line.unitPrice * line.input.quantity,
    0,
  );
  const discount = available.reduce((sum, line) => sum + line.discount, 0);

  return {
    lines,
    subtotal,
    discount,
    total: subtotal - discount,
    ...combineProductionDays(available.map((line) => line.configuration!)),
    hasUnavailableItems: available.length !== lines.length,
  };
}
