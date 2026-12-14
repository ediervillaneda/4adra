import { describe, it, expect } from 'vitest';
import { ClassicBalanceStrategy } from '../../../../src/domain/balance/ClassicBalanceStrategy';
import { Expense } from '../../../../src/domain/expense/Expense';
import { ExpenseId } from '../../../../src/domain/expense/ExpenseId';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { Money } from '../../../../src/domain/money/Money';
import { UserId } from '../../../../src/domain/user/UserId';

const NOW = new Date('2026-11-12T15:00:00Z');

function id(userId: string): UserId {
  return UserId.fromString(userId);
}

function expense(
  paidBy: string,
  amount: string,
  participants: string[],
  currency = 'COP',
): Expense {
  return Expense.create(
    ExpenseId.fromString(`exp_${paidBy}_${amount}`),
    GroupId.fromString('grp_casa'),
    {
      title: 'Gasto',
      description: null,
      categoryId: null,
      paidBy: id(paidBy),
      amount: Money.parsePositive(amount, currency),
      expenseDate: NOW,
      expenseTime: null,
      participants: participants.map(id),
    },
    { id: 'default', version: 1 },
    id(paidBy),
    NOW,
  );
}

function calculate(
  activeMembers: string[],
  expenses: Expense[],
  currency = 'COP',
): [string, string, string, string][] {
  return new ClassicBalanceStrategy()
    .calculate(currency, activeMembers.map(id), expenses)
    .map(({ userId, paid, consumed, balance }) => [
      userId.toString(),
      paid.toString(),
      consumed.toString(),
      balance.toString(),
    ]);
}

const THREE = ['usr_ana', 'usr_eva', 'usr_juan'];

describe('ClassicBalanceStrategy', () => {
  it('shouldNetOnlyConfirmedPaymentsAndKeepFormerParticipantsInZeroSum', () => {
    const rows = new ClassicBalanceStrategy().calculate(
      'COP',
      [id('usr_ana')],
      [],
      [
        {
          fromUser: id('usr_zoe'),
          toUser: id('usr_ana'),
          amount: Money.parse('60', 'COP'),
          status: 'CONFIRMED',
        },
        {
          fromUser: id('usr_leo'),
          toUser: id('usr_ana'),
          amount: Money.parse('20', 'COP'),
          status: 'PENDING',
        },
      ],
    );
    expect(
      rows.map(({ userId, sent, received, balance }) => [
        userId.toString(),
        sent.toString(),
        received.toString(),
        balance.toString(),
      ]),
    ).toEqual([
      ['usr_ana', '0', '60', '-60'],
      ['usr_zoe', '60', '0', '60'],
    ]);
    expect(rows.reduce((total, row) => total.plus(row.balance), Money.zero('COP')).toString()).toBe(
      '0',
    );
  });

  it('shouldCreditThePayerAndChargeEachParticipant', () => {
    expect(calculate(THREE, [expense('usr_ana', '90000', THREE)])).toEqual([
      ['usr_ana', '90000', '30000', '60000'],
      ['usr_eva', '0', '30000', '-30000'],
      ['usr_juan', '0', '30000', '-30000'],
    ]);
  });

  it('shouldKeepTheExactResidualAndSumZero', () => {
    expect(calculate(THREE, [expense('usr_ana', '100', THREE)])).toEqual([
      ['usr_ana', '100', '34', '66'],
      ['usr_eva', '0', '33', '-33'],
      ['usr_juan', '0', '33', '-33'],
    ]);
  });

  it('shouldNetSeveralExpensesWithDifferentPayers', () => {
    const expenses = [
      expense('usr_ana', '90000', THREE),
      expense('usr_juan', '30000', ['usr_ana', 'usr_juan']),
    ];

    expect(calculate(THREE, expenses)).toEqual([
      ['usr_ana', '90000', '45000', '45000'],
      ['usr_eva', '0', '30000', '-30000'],
      ['usr_juan', '30000', '45000', '-15000'],
    ]);
  });

  it('shouldKeepCentsExactInTwoDecimalCurrencies', () => {
    expect(calculate(THREE, [expense('usr_ana', '0.05', THREE, 'USD')], 'USD')).toEqual([
      ['usr_ana', '0.05', '0.02', '0.03'],
      ['usr_eva', '0.00', '0.02', '-0.02'],
      ['usr_juan', '0.00', '0.01', '-0.01'],
    ]);
  });

  it('shouldListAnActiveMemberWithoutExpensesInZero', () => {
    expect(calculate(['usr_juan', 'usr_ana'], [])).toEqual([
      ['usr_ana', '0', '0', '0'],
      ['usr_juan', '0', '0', '0'],
    ]);
  });

  it('shouldKeepEveryoneWithExpensesEvenIfTheyAreNoLongerMembers', () => {
    const expenses = [
      // Zoe ya no está y debe 50; Leo ya no está y quedó saldado, pero pagó y consumió.
      expense('usr_ana', '100', ['usr_ana', 'usr_zoe']),
      expense('usr_leo', '30', ['usr_leo']),
    ];

    expect(calculate(['usr_ana'], expenses)).toEqual([
      ['usr_ana', '100', '50', '50'],
      ['usr_leo', '30', '30', '0'],
      ['usr_zoe', '0', '50', '-50'],
    ]);
  });

  it('shouldKeepPaidEqualToConsumedAndBeReproducible', () => {
    const expenses = [
      expense('usr_ana', '100', THREE),
      expense('usr_eva', '7', ['usr_eva']),
      expense('usr_juan', '1001', ['usr_ana', 'usr_eva']),
    ];

    const rows = calculate(THREE, expenses);

    const sum = (column: 1 | 2 | 3): bigint =>
      rows.reduce((total, row) => total + BigInt(row[column]), 0n);
    expect(sum(1)).toBe(sum(2));
    expect(sum(3)).toBe(0n);
    expect(calculate([...THREE].reverse(), [...expenses].reverse())).toEqual(rows);
  });

  it('shouldLeaveASoleParticipantSettled', () => {
    expect(calculate(['usr_ana'], [expense('usr_ana', '100', ['usr_ana'])])).toEqual([
      ['usr_ana', '100', '100', '0'],
    ]);
  });

  it.each([
    ['CANCELLED', '50', '-50'],
    ['REJECTED', '50', '-50'],
    ['PENDING', '50', '-50'],
    ['CONFIRMED', '20', '-20'],
  ] as const)('shouldApplyAPartialPaymentOnlyWhenConfirmed: %s', (status, credit, debt) => {
    const rows = new ClassicBalanceStrategy().calculate(
      'COP',
      [id('usr_ana'), id('usr_eva')],
      [expense('usr_ana', '100', ['usr_ana', 'usr_eva'])],
      [
        {
          fromUser: id('usr_eva'),
          toUser: id('usr_ana'),
          amount: Money.parse('30', 'COP'),
          status,
        },
      ],
    );

    expect(rows.map(({ balance }) => balance.toString())).toEqual([credit, debt]);
  });
});
