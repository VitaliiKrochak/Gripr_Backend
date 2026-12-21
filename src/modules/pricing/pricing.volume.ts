import type { MetalFamily } from '../../integrations/database/database.schema';
import type { MetalQuote } from './pricing.engine';

/** Grams per cm³ of the pure metal and of the usual rest of the alloy. */
const DENSITIES: Partial<Record<MetalFamily, { pure: number; rest: number }>> =
  {
    gold: { pure: 19.3, rest: 9.5 },
    silver: { pure: 10.49, rest: 8.96 },
    platinum: { pure: 21.45, rest: 12.4 },
    palladium: { pure: 12.02, rest: 12.4 },
  };

/**
 * Estimated alloy density from the volumes of its parts; `null` for metals
 * without a known composition. The real density depends on the recipe.
 */
export function defaultDensity(
  family: MetalFamily,
  fineness: number,
): number | null {
  const densities = DENSITIES[family];

  if (!densities) {
    return null;
  }

  const pureShare = fineness / 1000;
  return 1 / (pureShare / densities.pure + (1 - pureShare) / densities.rest);
}

/** The saved density of the metal, else the estimate. */
export function metalDensity(
  metal: Pick<MetalQuote, 'family' | 'fineness' | 'profile'>,
): number | null {
  return (
    metal.profile.densityGPerCm3 ?? defaultDensity(metal.family, metal.fineness)
  );
}

export interface VolumeWeight {
  volumeCm3: number;
  densityGPerCm3: number;
  /** The density is the estimate, not saved for the metal. */
  densityIsDefault: boolean;
  /** Weight of the finished piece. */
  weightGrams: number;
  /** Metal to buy, with the casting and polishing loss. */
  purchaseWeightGrams: number;
}

/** Metal a model of this volume needs; `null` without a density. */
export function volumeWeight(
  volumeCm3: number,
  metal: Pick<MetalQuote, 'family' | 'fineness' | 'profile'>,
  lossRate: number,
): VolumeWeight | null {
  const density = metalDensity(metal);

  if (density === null) {
    return null;
  }

  const weightGrams = volumeCm3 * density;

  return {
    volumeCm3,
    densityGPerCm3: density,
    densityIsDefault: metal.profile.densityGPerCm3 == null,
    weightGrams,
    purchaseWeightGrams:
      lossRate < 1 ? weightGrams / (1 - lossRate) : weightGrams,
  };
}
