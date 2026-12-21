import { defaultMetalProfile } from './pricing.settings';
import { defaultDensity, metalDensity, volumeWeight } from './pricing.volume';

const metal = (
  family: 'gold' | 'other',
  densityGPerCm3: number | null = null,
) => ({
  family,
  fineness: 585,
  profile: { ...defaultMetalProfile(family, 585), densityGPerCm3 },
});

describe('defaultDensity', () => {
  it.each([
    ['gold', 1000, 19.3],
    ['gold', 750, 15.34],
    ['gold', 585, 13.51],
    ['silver', 925, 10.36],
    ['platinum', 950, 20.69],
    ['palladium', 950, 12.04],
  ] as const)('estimates %s %i', (family, fineness, density) => {
    expect(defaultDensity(family, fineness)).toBeCloseTo(density, 2);
  });

  it('does not guess other metals', () => {
    expect(defaultDensity('other', 1000)).toBeNull();
  });
});

describe('volumeWeight', () => {
  it('adds the loss to the metal to buy', () => {
    const result = volumeWeight(0.3, metal('gold'), 0.1)!;

    expect(result.weightGrams).toBeCloseTo(4.054, 3);
    expect(result.purchaseWeightGrams).toBeCloseTo(4.505, 3);
    expect(result.densityIsDefault).toBe(true);
  });

  it('prefers the density saved for the metal', () => {
    expect(metalDensity(metal('gold', 13.1))).toBe(13.1);
    expect(volumeWeight(1, metal('other', 8.5), 0)).toEqual({
      volumeCm3: 1,
      densityGPerCm3: 8.5,
      densityIsDefault: false,
      weightGrams: 8.5,
      purchaseWeightGrams: 8.5,
    });
  });

  it('needs a density', () => {
    expect(volumeWeight(1, metal('other'), 0.1)).toBeNull();
  });
});
