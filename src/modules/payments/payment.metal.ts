import type { Order } from '../../integrations/database/database.schema';

export class MetalPaymentError extends Error {
  constructor(
    message: string,
    /** The state of the order, not the request, is the problem. */
    readonly conflict: boolean,
  ) {
    super(message);
  }
}

/**
 * Kopiykas of the metal an order takes: the requested part, else as much as
 * is left to pay. Never more than the metal is worth or the order needs.
 */
export function metalPaymentAmount(
  order: Pick<Order, 'store' | 'status' | 'total' | 'paidAmount'>,
  value: number | null,
  requested?: number,
): number {
  if (order.store !== 'gripr') {
    throw new MetalPaymentError('Only jewelry orders take metal', false);
  }

  if (order.status === 'cancelled' || order.status === 'refunded') {
    throw new MetalPaymentError('The order is closed', true);
  }

  if (!value) {
    throw new MetalPaymentError(
      'The metal has no value; enter manualValue for every row without a market rate',
      false,
    );
  }

  const due = order.total - order.paidAmount;

  if (due <= 0) {
    throw new MetalPaymentError('Nothing to pay for this order', true);
  }

  const amount = requested ?? Math.min(value, due);

  if (amount > value) {
    throw new MetalPaymentError(
      'amount is above the value of the metal',
      false,
    );
  }

  if (amount > due) {
    throw new MetalPaymentError('amount is above what is left to pay', true);
  }

  return amount;
}
