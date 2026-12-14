import { Expense } from '../../../shared/api';
import { NO_FILTERS, filterExpenses, groupByMonth } from './expense-filters';

function expense(overrides: Partial<Expense>): Expense {
  return {
    id: 'exp_1',
    groupId: 'grp_casa',
    title: 'Mercado',
    description: null,
    categoryId: null,
    paidBy: 'usr_ana',
    originalAmount: '100',
    currency: 'COP',
    exchangeRate: '1',
    convertedAmount: '100',
    calculationProfileVersion: 1,
    expenseDate: '2026-10-25T00:00:00.000Z',
    expenseTime: null,
    split: { type: 'EQUAL', participants: [{ userId: 'usr_ana', amount: '100' }] },
    status: 'ACTIVE',
    resourceVersion: 1,
    createdBy: 'usr_ana',
    createdAt: '2026-10-25T15:00:00.000Z',
    updatedAt: '2026-10-25T15:00:00.000Z',
    ...overrides,
  };
}

function idsOf(expenses: Expense[]): string[] {
  return expenses.map(({ id }) => id);
}

describe('filterExpenses', () => {
  it('shouldReturnEveryExpenseWithoutFilters', () => {
    const all = [expense({ id: 'a' }), expense({ id: 'b' })];

    expect(filterExpenses(all, NO_FILTERS)).toEqual(all);
  });

  it('shouldSearchTitleAndDescriptionIgnoringCaseAndAccents', () => {
    const all = [
      expense({ id: 'a', title: 'Galletas Cascabel' }),
      expense({ id: 'b', title: 'Taxi', description: 'Del aeropuerto, ¡qué día!' }),
      expense({ id: 'c', title: 'Luz' }),
    ];

    expect(idsOf(filterExpenses(all, { ...NO_FILTERS, search: '  CASCABEL ' }))).toEqual(['a']);
    expect(idsOf(filterExpenses(all, { ...NO_FILTERS, search: 'que dia' }))).toEqual(['b']);
    expect(idsOf(filterExpenses(all, { ...NO_FILTERS, search: 'zzz' }))).toEqual([]);
  });

  it('shouldKeepTheDaysFromAndToIncludingTheEnds', () => {
    const all = [
      expense({ id: 'a', expenseDate: '2026-10-01T00:00:00.000Z' }),
      expense({ id: 'b', expenseDate: '2026-10-15T00:00:00.000Z' }),
      expense({ id: 'c', expenseDate: '2026-10-31T00:00:00.000Z' }),
    ];

    expect(idsOf(filterExpenses(all, { ...NO_FILTERS, from: '2026-10-15' }))).toEqual(['b', 'c']);
    expect(idsOf(filterExpenses(all, { ...NO_FILTERS, to: '2026-10-15' }))).toEqual(['a', 'b']);
    expect(
      idsOf(filterExpenses(all, { ...NO_FILTERS, from: '2026-10-15', to: '2026-10-15' })),
    ).toEqual(['b']);
  });

  it('shouldMatchAMemberWhoPaidOrTakesPart', () => {
    const all = [
      expense({ id: 'paid', paidBy: 'usr_juan' }),
      expense({
        id: 'part',
        split: { type: 'EQUAL', participants: [{ userId: 'usr_juan', amount: '50' }] },
      }),
      expense({ id: 'none' }),
    ];

    expect(idsOf(filterExpenses(all, { ...NO_FILTERS, memberId: 'usr_juan' }))).toEqual([
      'paid',
      'part',
    ]);
  });

  it('shouldApplyEveryFilterAtTheSameTime', () => {
    const all = [
      expense({ id: 'a', title: 'Mercado', paidBy: 'usr_juan' }),
      expense({ id: 'b', title: 'Mercado', paidBy: 'usr_ana' }),
      expense({ id: 'c', title: 'Luz', paidBy: 'usr_juan' }),
    ];

    expect(
      idsOf(filterExpenses(all, { ...NO_FILTERS, search: 'mercado', memberId: 'usr_juan' })),
    ).toEqual(['a']);
  });
});

describe('groupByMonth', () => {
  it('shouldGroupByUtcMonthKeepingTheReceivedOrderAndCountingEachGroup', () => {
    const groups = groupByMonth([
      expense({ id: 'a', expenseDate: '2026-11-03T00:00:00.000Z' }),
      expense({ id: 'b', expenseDate: '2026-10-31T00:00:00.000Z' }),
      expense({ id: 'c', expenseDate: '2026-10-01T00:00:00.000Z' }),
    ]);

    expect(groups.map(({ month, expenses }) => [month, idsOf(expenses)])).toEqual([
      ['2026-11', ['a']],
      ['2026-10', ['b', 'c']],
    ]);
  });

  it('shouldReturnNoGroupsWithoutExpenses', () => {
    expect(groupByMonth([])).toEqual([]);
  });
});

describe('filtro por categoría', () => {
  it('shouldKeepOnlyTheExpensesOfTheChosenCategory', () => {
    const expenses = [
      { id: 'a', categoryId: 'taxi', title: '', description: null, expenseDate: '2026-11-17' },
      { id: 'b', categoryId: null, title: '', description: null, expenseDate: '2026-11-17' },
    ] as Expense[];

    const kept = filterExpenses(expenses, { ...NO_FILTERS, categoryId: 'taxi' });

    expect(kept.map(({ id }) => id)).toEqual(['a']);
  });
});
