import type { MarginTier, PricingSettings } from './pricing.settings';

/**
 * Sliding margin: every part of a cost has its own multiplier, like the
 * brackets of a progressive tax. Cheap items get a high multiplier, expensive
 * ones a low one, and a higher cost never gives a lower price.
 */

/** Part of a cost that falls into one tier. Money in kopiykas. */
export interface SlidingPart {
  from: number;
  /** `null` for the open last tier. */
  upTo: number | null;
  multiplier: number;
  cost: number;
  price: number;
}

export interface SlidingPrice {
  price: number;
  parts: SlidingPart[];
}

export function slidingPrice(cost: number, tiers: MarginTier[]): SlidingPrice {
  const parts: SlidingPart[] = [];
  let from = 0;

  for (const { upTo, multiplier } of tiers) {
    const partCost = Math.min(cost, upTo ?? Infinity) - from;

    if (!(partCost > 0)) {
      break;
    }

    parts.push({
      from,
      upTo,
      multiplier,
      cost: partCost,
      price: partCost * multiplier,
    });
    from = upTo ?? Infinity;
  }

  return { price: parts.reduce((sum, part) => sum + part.price, 0), parts };
}

export interface StoneRowInput {
  quantity: number;
  /** Purchase price per stone, kopiykas. */
  purchasePrice: number;
  /** Hand-entered multiplier of the purchase price; `null` is automatic. */
  stoneMultiplier: number | null;
}

export interface StoneRowPrice {
  cost: number;
  price: number;
  /** Price without the hand-entered multiplier. */
  automaticPrice: number;
  /** Lowest automatic price; a discount never goes below it. */
  minimumPrice: number;
  /** Hand-entered price below the minimum. */
  belowMinimum: boolean;
  reason: 'sliding' | 'minimum' | 'override';
  /** Tiers used by the sliding price. */
  parts: SlidingPart[];
}

/**
 * Price of a row of equal stones without setting. The tiers apply to the cost
 * of the whole row, so many small stones do not all get the top multiplier.
 */
export function stoneRowPrice(
  stone: StoneRowInput,
  settings: Pick<PricingSettings, 'stoneTiers' | 'stoneMinMultiplier'>,
): StoneRowPrice {
  const cost = Math.max(0, stone.quantity) * Math.max(0, stone.purchasePrice);
  const sliding = slidingPrice(cost, settings.stoneTiers);
  const minimumPrice = cost * settings.stoneMinMultiplier;
  const automaticPrice = Math.max(sliding.price, minimumPrice);
  const automatic = {
    cost,
    automaticPrice,
    minimumPrice,
    parts: sliding.parts,
  };

  if (stone.stoneMultiplier != null) {
    const price = cost * stone.stoneMultiplier;
    return {
      ...automatic,
      price,
      // A multiplier converted from a price may be a fraction of a kopiyka off.
      belowMinimum: price < minimumPrice - 1,
      reason: 'override',
    };
  }

  return {
    ...automatic,
    price: automaticPrice,
    belowMinimum: false,
    reason: sliding.price < minimumPrice ? 'minimum' : 'sliding',
  };
}
