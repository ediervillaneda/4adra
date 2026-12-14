import { Expense, SplitType } from '../../domain/expense/Expense';

/** Un gasto tal como lo devuelve la API (schema Expense de docs/api/openapi.yaml). */
export interface ExpenseView {
  id: string;
  groupId: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  paidBy: string;
  originalAmount: string;
  currency: string;
  exchangeRate: string;
  convertedAmount: string;
  calculationProfileVersion: number;
  expenseDate: string;
  /** Hora "de pared" HH:MM; `null` si el gasto no tiene hora. */
  expenseTime: string | null;
  split: {
    type: SplitType;
    participants: { userId: string; amount: string; percentage?: string; shares?: number }[];
  };
  status: string;
  resourceVersion: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export function toExpenseView(expense: Expense): ExpenseView {
  const amount = expense.amount.toString();
  return {
    id: expense.id.toString(),
    groupId: expense.groupId.toString(),
    title: expense.title,
    description: expense.description,
    categoryId: expense.categoryId,
    paidBy: expense.paidBy.toString(),
    originalAmount: amount,
    currency: expense.amount.currency,
    exchangeRate: expense.exchangeRate,
    // Sin multimoneda todavía: el monto convertido a la moneda base es el original (tasa 1).
    convertedAmount: amount,
    calculationProfileVersion: expense.calculationProfile.version,
    expenseDate: expense.expenseDate.toISOString(),
    expenseTime: expense.expenseTime,
    split: {
      type: expense.splitType,
      participants: expense.shares.map((share) => ({
        userId: share.userId.toString(),
        amount: share.amount.toString(),
        ...(share.percentage ? { percentage: share.percentage.toString() } : {}),
        ...(share.shares === undefined ? {} : { shares: share.shares }),
      })),
    },
    status: expense.status,
    resourceVersion: expense.version,
    createdBy: expense.createdBy.toString(),
    createdAt: expense.createdAt.toISOString(),
    updatedAt: expense.updatedAt.toISOString(),
  };
}
