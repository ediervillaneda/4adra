import { describe, it, expect } from 'vitest';
import { CATEGORIES, isCategoryId } from '../../../../src/domain/category/Category';
import { validateNewExpense } from '../../../../src/domain/expense/NewExpense';

describe('Category', () => {
  it('shouldHaveUniqueIds', () => {
    const ids = CATEGORIES.map(({ id }) => id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it('shouldRecognizeOnlyTheIdsOfTheCatalog', () => {
    expect([isCategoryId('taxi'), isCategoryId('yates'), isCategoryId(3)]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('shouldRejectAnExpenseWithACategoryOutsideTheCatalog', () => {
    const input = {
      title: 'Mercado',
      paidBy: 'usr_ana',
      expenseDate: '2026-11-17T00:00:00Z',
      categoryId: 'yates',
    };

    expect(() => validateNewExpense(input, 'COP')).toThrow(
      expect.objectContaining({
        details: [{ field: 'categoryId', reason: 'unknown_category' }],
      }),
    );
  });
});
