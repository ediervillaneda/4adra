import { describe, it, expect } from 'vitest';
import { Expense } from '../../../../src/domain/expense/Expense';
import { ExpenseId } from '../../../../src/domain/expense/ExpenseId';
import { validateNewExpense } from '../../../../src/domain/expense/NewExpense';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { UserId } from '../../../../src/domain/user/UserId';

const NOW = new Date('2026-11-12T15:00:00Z');

function expense(weights: [string, unknown][], amount: string, currency = 'COP'): Expense {
  return Expense.create(
    ExpenseId.fromString('exp_1'),
    GroupId.fromString('grp_casa'),
    validateNewExpense(
      {
        title: 'Hotel',
        paidBy: 'user-a',
        amount,
        currency,
        expenseDate: '2026-11-18T00:00:00Z',
        split: {
          type: 'SHARES',
          participants: weights.map(([userId, shares]) => ({ userId, shares })),
        },
      },
      currency,
    ),
    { id: 'default', version: 1 },
    UserId.fromString('user-a'),
    NOW,
  );
}

function shares(created: Expense): [string, string, number | undefined][] {
  return created.shares.map(({ userId, amount, shares }) => [
    userId.toString(),
    amount.toString(),
    shares,
  ]);
}

describe('Reparto por partes', () => {
  it('shouldSkipZeroAmountsWhenRemovingAnExcessUnit', () => {
    const created = expense(
      [
        ['user-a', 1],
        ['user-b', 25],
        ['user-c', 25],
        ['user-d', 25],
      ],
      '2',
    );

    expect(shares(created)).toEqual([
      ['user-a', '0', 1],
      ['user-b', '0', 25],
      ['user-c', '1', 25],
      ['user-d', '1', 25],
    ]);
  });

  it('shouldKeepTheWeightSumExactAboveTheSafeIntegerLimit', () => {
    const max = Number.MAX_SAFE_INTEGER;
    const created = expense(
      [
        ['user-a', max - 1],
        ['user-b', max],
      ],
      '5',
    );

    expect(shares(created)).toEqual([
      ['user-a', '2', max - 1],
      ['user-b', '3', max],
    ]);
  });

  it.each([
    ['USD', '100.00', [1, 2], ['33.33', '66.67']],
    ['COP', '100', [1, 1, 1], ['34', '33', '33']],
    ['USD', '1.00', [1, 1, 1, 1, 1, 1], ['0.16', '0.16', '0.17', '0.17', '0.17', '0.17']],
    ['COP', '5', [1, 1], ['3', '2']],
  ])('shouldAllocate %s %s by shares %j', (currency, amount, weights, expected) => {
    const entries: [string, number][] = weights.map((weight, index) => [`user-${index}`, weight]);
    const created = expense([...entries].reverse(), amount, currency);

    expect(created.splitType).toBe('SHARES');
    expect(shares(created)).toEqual(
      entries.map(([userId, weight], index) => [userId, expected[index], weight]),
    );
  });
});
