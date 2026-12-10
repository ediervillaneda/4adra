import { Expense, ExpenseStatus } from '../../src/domain/expense/Expense';
import { ExpenseId } from '../../src/domain/expense/ExpenseId';
import { GroupId } from '../../src/domain/group/GroupId';
import {
  ExpenseCreationResult,
  ExpenseDeletion,
  ExpenseRepository,
  ExpenseRevision,
  ExpenseRevisionKey,
} from '../../src/domain/expense/ExpenseRepository';

import { UserId } from '../../src/domain/user/UserId';

/** ExpenseRepository en memoria para pruebas unitarias de los casos de uso. */
export class InMemoryExpenseRepository implements ExpenseRepository {
  readonly stored: Expense[] = [];
  private readonly keys = new Map<string, { expense: Expense; fingerprint: string }>();

  private readonly deleted = new Set<Expense>();

  softDelete({ groupId, expenseId, version }: ExpenseDeletion): Promise<boolean> {
    const expense = this.findStored(groupId, expenseId);
    if (!expense || this.deleted.has(expense) || expense.version !== version) {
      return Promise.resolve(false);
    }
    this.deleted.add(expense);
    return Promise.resolve(true);
  }

  findStatus(groupId: GroupId, expenseId: ExpenseId): Promise<ExpenseStatus | null> {
    const expense = this.findStored(groupId, expenseId);
    return Promise.resolve(
      expense && this.deleted.has(expense) ? 'DELETED' : (expense?.status ?? null),
    );
  }

  private findStored(groupId: GroupId, expenseId: ExpenseId): Expense | undefined {
    return this.stored.find(
      (expense) =>
        expense.groupId.toString() === groupId.toString() &&
        expense.id.toString() === expenseId.toString(),
    );
  }

  createIdempotent(
    expense: Expense,
    idempotencyKey: string,
    fingerprint: string,
  ): Promise<ExpenseCreationResult> {
    const scopedKey = `${expense.createdBy.toString()}:${idempotencyKey}`;
    const previous = this.keys.get(scopedKey);
    if (previous) {
      return Promise.resolve(
        previous.fingerprint === fingerprint
          ? { status: 'REPLAYED', expense: previous.expense }
          : { status: 'IDEMPOTENCY_CONFLICT' },
      );
    }
    this.keys.set(scopedKey, { expense, fingerprint });
    this.stored.push(expense);
    return Promise.resolve({ status: 'CREATED', expense });
  }

  private readonly revisionKeys = new Map<string, ExpenseRevisionKey>();

  findRevisionKey(actorId: UserId, key: string): Promise<ExpenseRevisionKey | null> {
    return Promise.resolve(this.revisionKeys.get(`${actorId.toString()}:${key}`) ?? null);
  }

  revise({ expense, actorId, idempotencyKey, fingerprint }: ExpenseRevision): Promise<boolean> {
    const expenseId = expense.id.toString();
    const key = `${actorId.toString()}:${idempotencyKey}`;
    const index = this.stored.findIndex(
      (current) =>
        current.id.toString() === expenseId &&
        current.version === expense.version - 1 &&
        !this.deleted.has(current),
    );
    if (index === -1 || this.revisionKeys.has(key)) {
      return Promise.resolve(false);
    }
    this.stored[index] = expense;
    this.revisionKeys.set(key, { expenseId, fingerprint });
    return Promise.resolve(true);
  }

  listActive(groupId: GroupId): Promise<Expense[]> {
    return Promise.resolve(
      this.stored.filter(
        (expense) =>
          expense.groupId.toString() === groupId.toString() &&
          expense.status === 'ACTIVE' &&
          !this.deleted.has(expense),
      ),
    );
  }

  async findActive(groupId: GroupId, expenseId: ExpenseId): Promise<Expense | null> {
    const expenses = await this.listActive(groupId);
    return expenses.find((expense) => expense.id.toString() === expenseId.toString()) ?? null;
  }
}
