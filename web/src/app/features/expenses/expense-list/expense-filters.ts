import { Expense } from '../../../shared/api';

/** Filtros de la lista de gastos. `from` y `to` son días ("2026-10-25") y `memberId` y `categoryId` vacíos son "cualquiera". */
export interface ExpenseFilters {
  search: string;
  from: string;
  to: string;
  memberId: string;
  categoryId: string;
}

export const NO_FILTERS: ExpenseFilters = {
  search: '',
  from: '',
  to: '',
  memberId: '',
  categoryId: '',
};

/** Los gastos de un mes (`month` = "2026-10", en UTC como la fecha del gasto), en el orden recibido. */
export interface ExpenseMonth {
  month: string;
  expenses: Expense[];
}

/** Solo muestra: no cambia ningún monto ni cálculo, únicamente deja ver menos gastos. */
export function filterExpenses(expenses: Expense[], filters: ExpenseFilters): Expense[] {
  const search = normalize(filters.search);
  return expenses.filter((expense) => {
    const day = expense.expenseDate.slice(0, 10);
    return (
      (search === '' ||
        normalize(`${expense.title} ${expense.description ?? ''}`).includes(search)) &&
      (filters.from === '' || day >= filters.from) &&
      (filters.to === '' || day <= filters.to) &&
      (filters.categoryId === '' || expense.categoryId === filters.categoryId) &&
      (filters.memberId === '' ||
        expense.paidBy === filters.memberId ||
        expense.split.participants.some(({ userId }) => userId === filters.memberId))
    );
  });
}

/** Agrupa por mes sin reordenar: el backend ya los entrega del más reciente al más antiguo. */
export function groupByMonth(expenses: Expense[]): ExpenseMonth[] {
  const months: ExpenseMonth[] = [];
  for (const expense of expenses) {
    const month = expense.expenseDate.slice(0, 7);
    const last = months.at(-1);
    if (last?.month === month) {
      last.expenses.push(expense);
    } else {
      months.push({ month, expenses: [expense] });
    }
  }
  return months;
}

/** Minúsculas y sin tildes, para que "reunion" encuentre "Reunión". */
function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}
