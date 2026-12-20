import { MAX_LINE_QUANTITY } from './cart.dto';

export interface CartLine {
  id: string;
  productId: string;
  optionValueIds: string[];
  engravingText: string | null;
  quantity: number;
}

/** The same piece: product, options in any order, and engraving. */
export function isSameLine(
  a: Omit<CartLine, 'id' | 'quantity'>,
  b: Omit<CartLine, 'id' | 'quantity'>,
): boolean {
  return (
    a.productId === b.productId &&
    a.engravingText === b.engravingText &&
    sameIds(a.optionValueIds, b.optionValueIds)
  );
}

/**
 * Puts a guest's lines into an account's cart: equal lines are added
 * together up to the line limit, the others are moved.
 */
export function mergeCartLines(
  account: CartLine[],
  guest: CartLine[],
): {
  quantities: Array<{ id: string; quantity: number }>;
  moved: string[];
  removed: string[];
} {
  const cart = account.map((line) => ({ ...line }));
  const changed = new Set<CartLine>();
  const moved: string[] = [];
  const removed: string[] = [];

  for (const line of guest) {
    const equal = cart.find((other) => isSameLine(other, line));

    if (equal) {
      equal.quantity = Math.min(
        equal.quantity + line.quantity,
        MAX_LINE_QUANTITY,
      );
      changed.add(equal);
      removed.push(line.id);
    } else {
      cart.push({ ...line });
      moved.push(line.id);
    }
  }

  return {
    quantities: [...changed].map(({ id, quantity }) => ({ id, quantity })),
    moved,
    removed,
  };
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && [...a].sort().join() === [...b].sort().join();
}
