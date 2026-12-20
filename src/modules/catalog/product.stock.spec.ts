import type { ConfigurableGroup } from './product.configuration';
import { configureProduct } from './product.configuration';
import {
  applyStock,
  readySelections,
  StockedProduct,
  stockSelectionError,
  stockValueIds,
} from './product.stock';

function value(id: string, overrides = {}) {
  return {
    id,
    label: id,
    priceDelta: 0,
    productionDaysDelta: 0,
    isDefault: false,
    isAvailable: true,
    ...overrides,
  };
}

const groups: ConfigurableGroup[] = [
  {
    id: 'size',
    name: 'Розмір',
    kind: 'size',
    isRequired: true,
    values: [
      value('s16', { isDefault: true }),
      value('s17', { productionDaysDelta: 4 }),
      value('s18', { isAvailable: false }),
    ],
  },
  {
    id: 'coating',
    name: 'Покриття',
    kind: 'coating',
    isRequired: false,
    values: [value('rhodium')],
  },
  {
    id: 'engraving',
    name: 'Гравіювання',
    kind: 'engraving',
    isRequired: false,
    values: [value('engraved', { productionDaysDelta: 2 })],
  },
];

function product(overrides: Partial<StockedProduct> = {}): StockedProduct {
  return {
    basePrice: 100,
    productionDaysMin: 10,
    productionDaysMax: 14,
    availability: 'made_to_order',
    optionGroups: groups,
    stock: [
      { id: 'a', optionValueIds: ['s17'], quantity: 2 },
      { id: 'b', optionValueIds: ['s18'], quantity: 1 },
      { id: 'c', optionValueIds: ['s16'], quantity: 0 },
    ],
    ...overrides,
  };
}

function decide(
  item: StockedProduct,
  ids: string[],
  quantity = 1,
  reserved?: Map<string, number>,
) {
  return applyStock(
    item,
    configureProduct(item, ids, ids.includes('engraved') ? 'Текст' : null),
    quantity,
    reserved,
  );
}

describe('product stock', () => {
  it('identifies a choice without engraving and in a fixed order', () => {
    expect(
      stockValueIds([
        { kind: 'size', valueId: 'B' },
        { kind: 'engraving', valueId: 'e' },
        { kind: 'metal', valueId: 'a' },
      ]),
    ).toEqual(['a', 'b']);
  });

  it('takes a ready piece without production time', () => {
    expect(decide(product(), ['s17'])).toEqual({
      fromStock: true,
      stockId: 'a',
      available: 2,
      canOrder: true,
      productionDaysMin: 0,
      productionDaysMax: 0,
    });
  });

  it('adds only the engraving time to a ready piece', () => {
    expect(decide(product(), ['s17', 'engraved'])).toMatchObject({
      fromStock: true,
      productionDaysMin: 2,
      productionDaysMax: 2,
    });
  });

  it('makes other choices to order when the product allows it', () => {
    for (const ids of [['s16'], ['s17', 'rhodium']]) {
      expect(decide(product(), ids)).toMatchObject({
        fromStock: false,
        stockId: null,
        canOrder: true,
      });
    }

    expect(
      decide(product({ availability: 'in_stock' }), ['s16']),
    ).toMatchObject({ fromStock: false, canOrder: false });
  });

  it('never splits a quantity and respects reserved pieces', () => {
    expect(decide(product(), ['s17'], 3)).toMatchObject({
      fromStock: false,
      available: 2,
      productionDaysMin: 14,
    });
    expect(decide(product(), ['s17'], 2, new Map([['a', 1]]))).toMatchObject({
      fromStock: false,
      available: 1,
    });
  });

  it('lists ready choices that can be selected', () => {
    expect(readySelections(product())).toEqual([['s17']]);
    expect(
      readySelections({
        optionGroups: [],
        stock: [{ id: 'a', optionValueIds: [], quantity: 1 }],
      }),
    ).toEqual([[]]);
  });

  it.each([
    [['s16'], null],
    [['s16', 'rhodium'], null],
    [['s18'], null],
    [[], 'needs an option of "Розмір"'],
    [['s16', 's17'], 'more than one option'],
    [['s16', 'engraved'], 'without engraving'],
    [['s16', 'other'], 'does not belong'],
    [['s16', 's16'], 'twice'],
  ])('checks the choice %j', (ids, error) => {
    const result = stockSelectionError(groups, ids);

    if (error) {
      expect(result).toContain(error);
    } else {
      expect(result).toBeNull();
    }
  });
});
