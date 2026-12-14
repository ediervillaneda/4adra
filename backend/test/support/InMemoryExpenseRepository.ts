import { Expense, ExpenseStatus } from '../../src/domain/expense/Expense';
import { ExpenseId } from '../../src/domain/expense/ExpenseId';
import { GroupId } from '../../src/domain/group/GroupId';
import {
  ExpenseCreationResult,
  ExpenseStatusChange,
  ExpenseRepository,
  ExpenseRevision,
  ExpenseRevisionKey,
} from '../../src/domain/expense/ExpenseRepository';

import { UserId } from '../../src/domain/user/UserId';

/** ExpenseRepository en memoria para pruebas unitarias de los casos de uso. */
export class InMemoryExpenseRepository implements ExpenseRepository {
  readonly stored: Expense[] = [];
  private readonly keys = new Map<string, { expense: Expense; fingerprint: string }>();

  softDelete(change: ExpenseStatusChange): Promise<boolean> {
    return this.changeStatus(change, 'ACTIVE', 'DELETED');
  }

  restore(change: ExpenseStatusChange): Promise<boolean> {
    return this.changeStatus(change, 'DELETED', 'ACTIVE');
  }

  private changeStatus(
    { groupId, expenseId, version, at }: ExpenseStatusChange,
    previousStatus: ExpenseStatus,
    status: ExpenseStatus,
  ): Promise<boolean> {
    const expense = this.findStored(groupId, expenseId);
    if (!expense || expense.status !== previousStatus || expense.version !== version) {
      return Promise.resolve(false);
    }
    this.stored[this.stored.indexOf(expense)] = Expense.restore({
      id: expense.id,
      groupId: expense.groupId,
      title: expense.title,
      description: expense.description,
      categoryId: expense.categoryId,
      paidBy: expense.paidBy,
      amount: expense.amount,
      exchangeRate: expense.exchangeRate,
      expenseDate: expense.expenseDate,
      expenseTime: expense.expenseTime,
      splitType: expense.splitType,
      shares: [...expense.shares],
      calculationProfile: expense.calculationProfile,
      status,
      version: version + 1,
      createdBy: expense.createdBy,
      createdAt: expense.createdAt,
      updatedAt: at,
    });
    return Promise.resolve(true);
  }

  findStatus(groupId: GroupId, expenseId: ExpenseId): Promise<ExpenseStatus | null> {
    return Promise.resolve(this.findStored(groupId, expenseId)?.status ?? null);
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
        current.status === 'ACTIVE',
    );
    if (index === -1 || this.revisionKeys.has(key)) {
      return Promise.resolve(false);
    }
    this.stored[index] = expense;
    this.revisionKeys.set(key, { expenseId, fingerprint });
    return Promise.resolve(true);
  }

  listActive(groupId: GroupId): Promise<Expense[]> {
    return this.listByStatus(groupId, 'ACTIVE');
  }

  listDeleted(groupId: GroupId): Promise<Expense[]> {
    return this.listByStatus(groupId, 'DELETED');
  }

  private listByStatus(groupId: GroupId, status: ExpenseStatus): Promise<Expense[]> {
    return Promise.resolve(
      this.stored
        .filter(
          (expense) =>
            expense.groupId.toString() === groupId.toString() && expense.status === status,
        )
        .sort(
          (a, b) =>
            b.expenseDate.getTime() - a.expenseDate.getTime() ||
            (b.expenseTime ?? '00:00').localeCompare(a.expenseTime ?? '00:00') ||
            b.id.toString().localeCompare(a.id.toString()),
        ),
    );
  }

  async findActive(groupId: GroupId, expenseId: ExpenseId): Promise<Expense | null> {
    const expenses = await this.listActive(groupId);
    return expenses.find((expense) => expense.id.toString() === expenseId.toString()) ?? null;
  }
}
