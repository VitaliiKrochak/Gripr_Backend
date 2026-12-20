import { mergeCartLines } from './cart.lines';
import type { CartLine } from './cart.lines';

const line = (id: string, values: Partial<CartLine> = {}): CartLine => ({
  id,
  productId: 'ring',
  optionValueIds: ['gold', 's17'],
  engravingText: null,
  quantity: 1,
  ...values,
});

describe('mergeCartLines', () => {
  it('adds equal lines together, with options in any order', () => {
    expect(
      mergeCartLines(
        [line('a', { quantity: 2 })],
        [line('g', { optionValueIds: ['s17', 'gold'], quantity: 3 })],
      ),
    ).toEqual({
      quantities: [{ id: 'a', quantity: 5 }],
      moved: [],
      removed: ['g'],
    });
  });

  it('keeps the line limit', () => {
    const { quantities } = mergeCartLines(
      [line('a', { quantity: 6 })],
      [line('g', { quantity: 6 })],
    );
    expect(quantities).toEqual([{ id: 'a', quantity: 10 }]);
  });

  it('moves lines that differ in product, options, or engraving', () => {
    expect(
      mergeCartLines(
        [line('a')],
        [
          line('g1', { productId: 'earrings' }),
          line('g2', { optionValueIds: ['gold'] }),
          line('g3', { engravingText: 'Олена' }),
        ],
      ),
    ).toEqual({ quantities: [], moved: ['g1', 'g2', 'g3'], removed: [] });
  });

  it('also joins equal lines of the guest', () => {
    expect(
      mergeCartLines([], [line('g1'), line('g2', { quantity: 2 })]),
    ).toEqual({
      quantities: [{ id: 'g1', quantity: 3 }],
      moved: ['g1'],
      removed: ['g2'],
    });
  });
});
