import { describe, it, expect } from 'vitest';
import { Expense } from '../../../../src/domain/expense/Expense';
import { ExpenseId } from '../../../../src/domain/expense/ExpenseId';
import { validateNewExpense } from '../../../../src/domain/expense/NewExpense';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { UserId } from '../../../../src/domain/user/UserId';

const NOW = new Date('2026-11-12T15:00:00Z');

function body(participants: unknown[], amount = '90.00'): Record<string, unknown> {
  return {
    title: 'Cena',
    paidBy: 'user-a',
    amount,
    currency: 'USD',
    expenseDate: '2026-11-18T00:00:00Z',
    split: { type: 'EXACT_AMOUNT', participants },
  };
}

function expenseFrom(input: unknown): Expense {
  return Expense.create(
    ExpenseId.fromString('exp_1'),
    GroupId.fromString('grp_casa'),
    validateNewExpense(input, 'USD'),
    { id: 'default', version: 1 },
    UserId.fromString('user-a'),
    NOW,
  );
}

describe('Reparto por montos exactos', () => {
  it('shouldKeepEveryExactAmountOrderedByUserId', () => {
    const expense = expenseFrom(
      body([
        { userId: 'user-b', amount: '50.00' },
        { userId: 'user-a', amount: '40' },
      ]),
    );

    expect(expense.splitType).toBe('EXACT_AMOUNT');
    expect(
      expense.shares.map(({ userId, amount }) => [userId.toString(), amount.toString()]),
    ).toEqual([
      ['user-a', '40.00'],
      ['user-b', '50.00'],
    ]);
  });

  it('shouldRejectAmountsThatDoNotAddUpToTheTotal', () => {
    for (const second of ['45.00', '50.01']) {
      expect(
        () =>
          expenseFrom(
            body([
              { userId: 'user-a', amount: '40.00' },
              { userId: 'user-b', amount: second },
            ]),
          ),
        second,
      ).toThrow(expect.objectContaining({ code: 'INVALID_SPLIT' }));
    }
  });

  it('shouldRejectAMissingZeroOrMalformedAmount', () => {
    for (const amount of [undefined, 50, '0', '-1', '50.001', 'abc']) {
      expect(
        () =>
          expenseFrom(
            body([
              { userId: 'user-a', amount: '90.00' },
              { userId: 'user-b', amount },
            ]),
          ),
        String(amount),
      ).toThrow(expect.objectContaining({ code: 'INVALID_SPLIT' }));
    }
  });
});
