import { describe, it, expect } from 'vitest';
import { InvalidSplitException } from '../../../../src/domain/expense/errors';
import { Expense } from '../../../../src/domain/expense/Expense';
import { ExpenseId } from '../../../../src/domain/expense/ExpenseId';
import { validateNewExpense } from '../../../../src/domain/expense/NewExpense';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { Money } from '../../../../src/domain/money/Money';
import { UserId } from '../../../../src/domain/user/UserId';

/** Casos de docs/TestingGuide.md § "Pruebas de dominio obligatorias", para las 4 estrategias. */
type SplitType = 'EQUAL' | 'EXACT_AMOUNT' | 'PERCENTAGE' | 'SHARES';

const TYPES: SplitType[] = ['EQUAL', 'EXACT_AMOUNT', 'PERCENTAGE', 'SHARES'];

/** Un reparto válido entre dos personas: `half` es la mitad del monto. */
function participants(type: SplitType, userIds: string[], half: string): unknown[] {
  const extra: Record<SplitType, object> = {
    EQUAL: {},
    EXACT_AMOUNT: { amount: half },
    PERCENTAGE: { percentage: '50' },
    SHARES: { shares: 1 },
  };
  return userIds.map((userId) => ({ userId, ...extra[type] }));
}

function split(
  type: SplitType,
  userIds: string[],
  amount: string,
  half: string,
  currency: string,
): Expense {
  const data = validateNewExpense(
    {
      title: 'Cena',
      paidBy: 'user-a',
      amount,
      currency,
      expenseDate: '2026-11-18T00:00:00Z',
      split: { type, participants: participants(type, userIds, half) },
    },
    currency,
  );
  return Expense.create(
    ExpenseId.fromString('exp_1'),
    GroupId.fromString('grp_casa'),
    data,
    { id: 'default', version: 1 },
    UserId.fromString('user-a'),
    new Date('2026-11-18T00:00:00Z'),
  );
}

describe.each(TYPES)('Reglas comunes del reparto %s', (type) => {
  it.each([
    ['COP', '100', '50'],
    ['USD', '10.50', '5.25'],
  ])('shouldAddUpToTheTotalIn %s', (currency, amount, half) => {
    const expense = split(type, ['user-b', 'user-a'], amount, half, currency);

    const total = expense.shares.reduce(
      (sum, share) => sum.plus(share.amount),
      Money.zero(currency),
    );
    expect(total.toString()).toBe(expense.amount.toString());
  });

  it('shouldNotDependOnTheOrderOfTheParticipants', () => {
    const amounts = (userIds: string[]): string[] =>
      split(type, userIds, '100', '50', 'COP').shares.map(
        ({ userId, amount }) => `${userId.toString()}:${amount.toString()}`,
      );

    expect(amounts(['user-b', 'user-a'])).toEqual(amounts(['user-a', 'user-b']));
  });

  it('shouldRejectARepeatedParticipant', () => {
    expect(() => split(type, ['user-a', 'user-a'], '100', '50', 'COP')).toThrow(
      InvalidSplitException,
    );
  });

  it.each(['0', '-100'])('shouldRejectTheTotalAmount %s', (amount) => {
    expect(() => split(type, ['user-a', 'user-b'], amount, '50', 'COP')).toThrow();
  });
});
