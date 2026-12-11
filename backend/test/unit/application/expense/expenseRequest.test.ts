import { describe, it, expect } from 'vitest';
import { fingerprintOf } from '../../../../src/application/expense/expenseRequest';
import { validateNewExpense } from '../../../../src/domain/expense/NewExpense';

function expenseWith(
  overrides: Record<string, unknown> = {},
): ReturnType<typeof validateNewExpense> {
  return validateNewExpense(
    {
      title: 'Mercado',
      paidBy: 'user-a',
      amount: '150000',
      currency: 'COP',
      expenseDate: '2026-11-18T00:00:00Z',
      split: { type: 'EQUAL', participants: [{ userId: 'user-a' }] },
      ...overrides,
    },
    'COP',
  );
}

describe('fingerprintOf', () => {
  it('shouldNotChangeTheFingerprintOfAnExpenseWithoutTime', () => {
    expect(fingerprintOf(expenseWith())).toBe(fingerprintOf(expenseWith({ expenseTime: null })));
    expect(fingerprintOf(expenseWith())).not.toContain('expenseTime');
  });

  it('shouldChangeTheFingerprintWhenTheTimeChanges', () => {
    const withoutTime = fingerprintOf(expenseWith());
    const morning = fingerprintOf(expenseWith({ expenseTime: '09:00' }));
    const evening = fingerprintOf(expenseWith({ expenseTime: '21:00' }));

    expect(new Set([withoutTime, morning, evening]).size).toBe(3);
  });
});
