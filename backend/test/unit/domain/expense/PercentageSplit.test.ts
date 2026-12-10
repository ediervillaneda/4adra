import { describe, it, expect } from 'vitest';
import { Expense } from '../../../../src/domain/expense/Expense';
import { ExpenseId } from '../../../../src/domain/expense/ExpenseId';
import { validateNewExpense } from '../../../../src/domain/expense/NewExpense';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { UserId } from '../../../../src/domain/user/UserId';

const NOW = new Date('2026-11-12T15:00:00Z');

function expense(percentages: [string, unknown][], amount: string, currency = 'COP'): Expense {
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
          type: 'PERCENTAGE',
          participants: percentages.map(([userId, percentage]) => ({ userId, percentage })),
        },
      },
      currency,
    ),
    { id: 'default', version: 1 },
    UserId.fromString('user-a'),
    NOW,
  );
}

function shares(created: Expense): [string, string, string | undefined][] {
  return created.shares.map(({ userId, amount, percentage }) => [
    userId.toString(),
    amount.toString(),
    percentage?.toString(),
  ]);
}

describe('Reparto por porcentajes', () => {
  it('shouldSplitSixtyFortyKeepingEachPercentageOrderedByUserId', () => {
    const created = expense(
      [
        ['user-b', '40'],
        ['user-a', '60.00'],
      ],
      '500.00',
      'USD',
    );

    expect(created.splitType).toBe('PERCENTAGE');
    expect(shares(created)).toEqual([
      ['user-a', '300.00', '60'],
      ['user-b', '200.00', '40'],
    ]);
  });

  it('shouldGiveTheResidualByUserIdSoTheSharesAddUpExactly', () => {
    const created = expense(
      [
        ['user-c', '33.34'],
        ['user-a', '33.33'],
        ['user-b', '33.33'],
      ],
      '100',
    );

    // Truncado: 33, 33 y 33; el peso que sobra va al UserId menor.
    expect(shares(created)).toEqual([
      ['user-a', '34', '33.33'],
      ['user-b', '33', '33.33'],
      ['user-c', '33', '33.34'],
    ]);
  });

  it('shouldRoundHalfToEvenLikeTheDefaultProfile', () => {
    const created = expense(
      [
        ['user-a', '25'],
        ['user-b', '75'],
      ],
      '10',
    );

    // 2.5 redondea al par (2) y 7.5 al par (8).
    expect(shares(created).map(([, amount]) => amount)).toEqual(['2', '8']);
  });

  it('shouldSubtractTheExcessByUserIdWithoutLeavingAShareNegative', () => {
    const created = expense(
      [
        ['user-a', '1'],
        ['user-b', '33'],
        ['user-c', '33'],
        ['user-d', '33'],
      ],
      '2',
    );

    // Redondeado: 0, 1, 1 y 1 (suman 3). A user-a no se le puede restar: la resta pasa a user-b.
    expect(shares(created).map(([, amount]) => amount)).toEqual(['0', '0', '1', '1']);
  });

  it('shouldRejectPercentagesThatDoNotAddUpToOneHundred', () => {
    for (const second of ['39.99', '40.01', '50']) {
      expect(
        () =>
          expense(
            [
              ['user-a', '60'],
              ['user-b', second],
            ],
            '100',
          ),
        second,
      ).toThrow(expect.objectContaining({ code: 'INVALID_SPLIT' }));
    }
  });

  it('shouldRejectAMissingZeroOrMalformedPercentage', () => {
    for (const second of [undefined, 40, '0', '-40', '40.001', 'abc']) {
      expect(
        () =>
          expense(
            [
              ['user-a', '100'],
              ['user-b', second],
            ],
            '100',
          ),
        String(second),
      ).toThrow(expect.objectContaining({ code: 'INVALID_SPLIT' }));
    }
  });
});
