import type { JewelrySpecification } from '../../integrations/database/database.schema';
import { withStoneCuts } from './jewelry.specification';

describe('withStoneCuts', () => {
  const stone = { name: 'Сапфір', quantity: 1 };

  it('fills in the cut that older specifications do not have', () => {
    const saved = {
      stones: [stone, { ...stone, cut: 'oval' }],
    } as unknown as JewelrySpecification;
    expect(withStoneCuts(saved)?.stones.map(({ cut }) => cut)).toEqual([
      null,
      'oval',
    ]);
  });

  it('keeps a missing specification', () => {
    expect(withStoneCuts(null)).toBeNull();
  });
});
