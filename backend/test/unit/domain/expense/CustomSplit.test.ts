import { describe, it, expect } from 'vitest';
import { Expense } from '../../../../src/domain/expense/Expense';
import { ExpenseId } from '../../../../src/domain/expense/ExpenseId';
import { validateNewExpense } from '../../../../src/domain/expense/NewExpense';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { InvalidSplitException } from '../../../../src/domain/expense/errors';
import { UserId } from '../../../../src/domain/user/UserId';

const NOW = new Date('2026-11-12T15:00:00Z');

/** Un participante trae un importe fijo (`amount`) o un porcentaje (`percentage`). */
type Entry = { userId: string; amount?: unknown; percentage?: unknown };

function customExpense(entries: Entry[], amount: string, currency = 'COP'): Expense {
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
        split: { type: 'CUSTOM', participants: entries },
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

describe('Reparto combinado (docs/Algorithms.md § Custom Split)', () => {
  it('shouldSplitTheRemainderByPercentageAfterTheFixedAmounts', () => {
    const created = customExpense(
      [
        { userId: 'user-a', amount: '50000' },
        { userId: 'user-b', percentage: '50' },
        { userId: 'user-c', percentage: '50' },
      ],
      '200000',
    );

    expect(created.splitType).toBe('CUSTOM');
    expect(shares(created)).toEqual([
      ['user-a', '50000', undefined],
      ['user-b', '75000', '50'],
      ['user-c', '75000', '50'],
    ]);
  });

  it('shouldAdjustTheRoundingResidualByAscendingUserId', () => {
    // Saldo 100 tras el fijo de 1: cada parte redondea a 33 y la unidad que sobra va a user-b.
    const created = customExpense(
      [
        { userId: 'user-d', percentage: '33.34' },
        { userId: 'user-a', amount: '1' },
        { userId: 'user-c', percentage: '33.33' },
        { userId: 'user-b', percentage: '33.33' },
      ],
      '101',
    );

    expect(shares(created)).toEqual([
      ['user-a', '1', undefined],
      ['user-b', '34', '33.33'],
      ['user-c', '33', '33.33'],
      ['user-d', '33', '33.34'],
    ]);
  });

  it('shouldAcceptOnlyPercentagesThatAddUpToOneHundred', () => {
    const created = customExpense(
      [
        { userId: 'user-a', percentage: '25' },
        { userId: 'user-b', percentage: '75' },
      ],
      '100',
    );

    expect(created.splitType).toBe('CUSTOM');
    expect(shares(created)).toEqual([
      ['user-a', '25', '25'],
      ['user-b', '75', '75'],
    ]);
  });

  it('shouldAcceptOnlyFixedAmountsThatAddUpToTheTotal', () => {
    const created = customExpense(
      [
        { userId: 'user-a', amount: '40' },
        { userId: 'user-b', amount: '60' },
      ],
      '100',
    );

    expect(created.splitType).toBe('CUSTOM');
    expect(shares(created)).toEqual([
      ['user-a', '40', undefined],
      ['user-b', '60', undefined],
    ]);
  });

  it('shouldRejectFixedAmountsThatDoNotAddUpToTheTotalWhenThereAreNoPercentages', () => {
    expect(() =>
      customExpense(
        [
          { userId: 'user-a', amount: '40' },
          { userId: 'user-b', amount: '50' },
        ],
        '100',
      ),
    ).toThrow(InvalidSplitException);
  });

  it('shouldRejectFixedAmountsAboveTheTotal', () => {
    expect(() =>
      customExpense(
        [
          { userId: 'user-a', amount: '120' },
          { userId: 'user-b', percentage: '100' },
        ],
        '100',
      ),
    ).toThrow(InvalidSplitException);
  });

  it('shouldRejectPercentagesWhenNothingIsLeftToSplit', () => {
    expect(() =>
      customExpense(
        [
          { userId: 'user-a', amount: '100' },
          { userId: 'user-b', percentage: '100' },
        ],
        '100',
      ),
    ).toThrow(InvalidSplitException);
  });

  it('shouldRejectAParticipantWithBothAnAmountAndAPercentageOrNeither', () => {
    expect(() =>
      customExpense(
        [
          { userId: 'user-a', amount: '50', percentage: '50' },
          { userId: 'user-b', percentage: '50' },
        ],
        '100',
      ),
    ).toThrow(InvalidSplitException);
    expect(() =>
      customExpense([{ userId: 'user-a' }, { userId: 'user-b', percentage: '100' }], '100'),
    ).toThrow(InvalidSplitException);
  });

  it('shouldRejectPercentagesThatDoNotAddUpToOneHundred', () => {
    expect(() =>
      customExpense(
        [
          { userId: 'user-a', amount: '40' },
          { userId: 'user-b', percentage: '30' },
          { userId: 'user-c', percentage: '30' },
        ],
        '100',
      ),
    ).toThrow(InvalidSplitException);
  });
});
