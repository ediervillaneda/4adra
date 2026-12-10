import { ValidationException } from '../../domain/errors/ValidationException';
import { Expense } from '../../domain/expense/Expense';
import { ExpenseId } from '../../domain/expense/ExpenseId';
import { ExpenseRepository, ExpenseRevisionKey } from '../../domain/expense/ExpenseRepository';
import {
  ExpenseNotFoundException,
  IdempotencyConflictException,
  MemberNotActiveException,
  StaleVersionException,
} from '../../domain/expense/errors';
import { validateNewExpense } from '../../domain/expense/NewExpense';
import { GroupId } from '../../domain/group/GroupId';
import { UserId } from '../../domain/user/UserId';
import { GroupRepository } from '../../domain/group/GroupRepository';
import { ROLES_THAT_WRITE_EXPENSES } from '../../domain/group/MemberRole';
import { findGroupWhereActorHasRole } from '../group/findGroupWhereActorHasRole';
import { CreateExpenseCommand } from './CreateExpenseUseCase';
import { fingerprintOf, validateIdempotencyKey } from './expenseRequest';
import { ExpenseView, toExpenseView } from './ExpenseView';

export interface UpdateExpenseCommand extends CreateExpenseCommand {
  expenseId: string;
  ifMatch: string | undefined;
}

export class UpdateExpenseUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly expenseRepository: ExpenseRepository,
    private readonly generateId: () => string,
    private readonly now: () => Date,
  ) {}

  async execute(command: UpdateExpenseCommand): Promise<ExpenseView> {
    const groupId = GroupId.fromString(command.groupId);
    const actorId = command.actor.userId;
    const { group } = await findGroupWhereActorHasRole(
      this.groupRepository,
      groupId,
      actorId,
      ROLES_THAT_WRITE_EXPENSES,
    );
    const idempotencyKey = validateIdempotencyKey(command.idempotencyKey);
    const version = parseVersion(command.ifMatch);
    if (command.expenseId.trim() === '') {
      throw new ExpenseNotFoundException();
    }
    const expenseId = ExpenseId.fromString(command.expenseId);
    const data = validateNewExpense(command.input, group.defaultCurrency);
    const fingerprint = fingerprintOf(data);
    const replay = async (key: ExpenseRevisionKey): Promise<ExpenseView> => {
      if (key.expenseId !== expenseId.toString() || key.fingerprint !== fingerprint) {
        throw new IdempotencyConflictException();
      }
      return toExpenseView(await this.requireExpense(groupId, expenseId));
    };

    const current = await this.expenseRepository.findActive(groupId, expenseId);
    const key = await this.expenseRepository.findRevisionKey(actorId, idempotencyKey);
    if (key) {
      return replay(key);
    }
    if (!current) {
      throw new ExpenseNotFoundException();
    }
    if (current.version !== version) {
      throw new StaleVersionException();
    }

    const previousPeople = new Set(
      [current.paidBy, ...current.shares.map(({ userId }) => userId)].map((userId) =>
        userId.toString(),
      ),
    );
    const addedPeople = [data.paidBy, ...data.participants].filter(
      (userId) => !previousPeople.has(userId.toString()),
    );
    await this.requireActiveMembers(groupId, addedPeople);

    const expense = current.revise(data, this.now());
    const updated = await this.expenseRepository.revise({
      id: this.generateId(),
      expense,
      actorId,
      idempotencyKey,
      fingerprint,
      addedPeople,
    });
    if (updated) {
      return toExpenseView(expense);
    }

    // Otro pedido pudo consumir la clave entre la consulta inicial y la escritura.
    const concurrentKey = await this.expenseRepository.findRevisionKey(actorId, idempotencyKey);
    if (concurrentKey) {
      return replay(concurrentKey);
    }
    await findGroupWhereActorHasRole(
      this.groupRepository,
      groupId,
      actorId,
      ROLES_THAT_WRITE_EXPENSES,
    );
    const latest = await this.requireExpense(groupId, expenseId);
    if (latest.version === version) {
      await this.requireActiveMembers(groupId, addedPeople);
    }
    throw new StaleVersionException();
  }

  private async requireActiveMembers(groupId: GroupId, people: readonly UserId[]): Promise<void> {
    if (people.length === 0) {
      return;
    }
    const active = new Set(
      (await this.groupRepository.listActiveMembers(groupId)).map(({ userId }) =>
        userId.toString(),
      ),
    );
    if (people.some((userId) => !active.has(userId.toString()))) {
      throw new MemberNotActiveException();
    }
  }

  private async requireExpense(groupId: GroupId, expenseId: ExpenseId): Promise<Expense> {
    const expense = await this.expenseRepository.findActive(groupId, expenseId);
    if (!expense) {
      throw new ExpenseNotFoundException();
    }
    return expense;
  }
}

function parseVersion(value: string | undefined): number {
  const version = Number(value);
  if (!/^[1-9][0-9]*$/.test(value ?? '') || !Number.isSafeInteger(version)) {
    throw new ValidationException([{ field: 'If-Match', reason: 'must_be_positive_integer' }]);
  }
  return version;
}
