import { DEFAULT_PRICING_SETTINGS as settings } from './pricing.settings';
import { slidingPrice, stoneRowPrice } from './pricing.sliding';

const UAH = 100;
const stone = (
  quantity: number,
  purchasePrice: number,
  stoneMultiplier: number | null = null,
) => ({ quantity, purchasePrice: purchasePrice * UAH, stoneMultiplier });

describe('slidingPrice', () => {
  it.each([
    [0, 0],
    [10, 300],
    [50, 1_500],
    [100, 1_750],
    [500, 3_750],
    [1_000, 4_750],
    [15_000, 32_750],
    [100_000, 202_750],
  ])('prices a stone cost of %d UAH at %d UAH', (cost, price) => {
    expect(slidingPrice(cost * UAH, settings.stoneTiers).price).toBe(
      price * UAH,
    );
  });

  it('returns the used parts of the cost', () => {
    expect(slidingPrice(100 * UAH, settings.stoneTiers).parts).toEqual([
      { from: 0, upTo: 5_000, multiplier: 30, cost: 5_000, price: 150_000 },
      { from: 5_000, upTo: 50_000, multiplier: 5, cost: 5_000, price: 25_000 },
    ]);
  });

  it('never lowers the price when the cost grows', () => {
    let previous = 0;

    for (let cost = 1; cost < 100_000; cost += 97) {
      const { price } = slidingPrice(cost, settings.stoneTiers);
      expect(price).toBeGreaterThan(previous);
      previous = price;
    }
  });
});

describe('stoneRowPrice', () => {
  it('applies the tiers to the whole row, not to one stone', () => {
    expect(stoneRowPrice(stone(60, 10), settings).price).toBe(3_950 * UAH);
  });

  it('keeps the minimum multiplier when the tiers are lower', () => {
    const lowered = {
      stoneTiers: [{ upTo: null, multiplier: 1.2 }],
      stoneMinMultiplier: 2,
    };

    expect(stoneRowPrice(stone(1, 1_000), lowered)).toMatchObject({
      price: 2_000 * UAH,
      reason: 'minimum',
    });
  });

  it('lets a hand-entered multiplier win, also below the minimum', () => {
    expect(stoneRowPrice(stone(1, 1_000, 1.5), settings)).toMatchObject({
      price: 1_500 * UAH,
      automaticPrice: 4_750 * UAH,
      minimumPrice: 2_000 * UAH,
      belowMinimum: true,
      reason: 'override',
    });
    // 200 UAH entered as a price for a stone bought for 99.99 UAH.
    const exact = stoneRowPrice(stone(1, 99.99, 199.98 / 99.99), settings);
    expect(exact.belowMinimum).toBe(false);
  });
});
