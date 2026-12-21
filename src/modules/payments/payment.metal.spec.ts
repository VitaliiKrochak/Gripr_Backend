import { metalPaymentAmount } from './payment.metal';

const order = {
  store: 'gripr' as const,
  status: 'awaiting_production_payment' as const,
  total: 1_000,
  paidAmount: 400,
};

describe('metalPaymentAmount', () => {
  it('takes as much as is left to pay', () => {
    expect(metalPaymentAmount(order, 500)).toBe(500);
    expect(metalPaymentAmount(order, 900)).toBe(600);
    expect(metalPaymentAmount(order, 900, 250)).toBe(250);
  });

  it.each([
    ['a Lab order', { ...order, store: 'lab' as const }, 500, undefined, false],
    ['metal without a value', order, null, undefined, false],
    ['more than the value', order, 500, 501, false],
    ['more than the debt', order, 900, 601, true],
    ['a paid order', { ...order, paidAmount: 1_000 }, 500, undefined, true],
    [
      'a cancelled order',
      { ...order, status: 'cancelled' as const },
      500,
      undefined,
      true,
    ],
  ])('refuses %s', (_name, subject, value, requested, conflict) => {
    expect(() => metalPaymentAmount(subject, value, requested)).toThrow(
      expect.objectContaining({ conflict }) as Error,
    );
  });
});
