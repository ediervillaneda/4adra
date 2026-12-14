import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { fingerprintOf, validateIdempotencyKey } from './expenseRequest';
import { Expense } from '../../domain/expense/Expense';
import { ExpenseId } from '../../domain/expense/ExpenseId';
import { ExpenseRepository } from '../../domain/expense/ExpenseRepository';
import {
  IdempotencyConflictException,
  MemberNotActiveException,
} from '../../domain/expense/errors';
import { validateNewExpense } from '../../domain/expense/NewExpense';
import {
  GroupArchivedException,
  GroupNotFoundException,
  PermissionDeniedException,
} from '../../domain/group/errors';
import { GroupId } from '../../domain/group/GroupId';
import { GroupRepository } from '../../domain/group/GroupRepository';
import { ROLES_THAT_WRITE_EXPENSES } from '../../domain/group/MemberRole';
import { findGroupWhereActorHasRole } from '../group/findGroupWhereActorHasRole';
import { ExpenseView, toExpenseView } from './ExpenseView';

export interface CreateExpenseCommand {
  actor: AuthenticatedActor;
  groupId: string;
  /** Encabezado `Idempotency-Key` (no confiable). */
  idempotencyKey: string | undefined;
  /** Carga no confiable (cuerpo JSON). */
  input: unknown;
  requestId: string;
}

/** Owner, Administrator o Member registran un gasto repartido en partes iguales, por montos exactos, por porcentajes o por partes (docs/api/Expenses.md). */
export class CreateExpenseUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly expenseRepository: ExpenseRepository,
    private readonly generateId: () => string,
    private readonly now: () => Date,
  ) {}

  async execute(command: CreateExpenseCommand): Promise<ExpenseView> {
    const groupId = GroupId.fromString(command.groupId);
    const { group } = await findGroupWhereActorHasRole(
      this.groupRepository,
      groupId,
      command.actor.userId,
      ROLES_THAT_WRITE_EXPENSES,
    );
    const idempotencyKey = validateIdempotencyKey(command.idempotencyKey);
    const data = validateNewExpense(command.input, group.defaultCurrency);
    const activeMembers = new Set(
      (await this.groupRepository.listActiveMembers(groupId)).map((member) =>
        member.userId.toString(),
      ),
    );
    if (
      ![data.paidBy, ...data.participants].every((userId) => activeMembers.has(userId.toString()))
    ) {
      throw new MemberNotActiveException();
    }

    const expense = Expense.create(
      ExpenseId.fromString(this.generateId()),
      groupId,
      data,
      group.calculationProfile,
      command.actor.userId,
      this.now(),
    );
    const result = await this.expenseRepository.createIdempotent(
      expense,
      idempotencyKey,
      fingerprintOf(data),
      command.requestId,
    );
    if (result.status === 'GROUP_NOT_FOUND') {
      throw new GroupNotFoundException();
    }
    if (result.status === 'GROUP_ARCHIVED') {
      throw new GroupArchivedException();
    }
    if (result.status === 'PERMISSION_DENIED') {
      throw new PermissionDeniedException();
    }
    if (result.status === 'IDEMPOTENCY_CONFLICT') {
      throw new IdempotencyConflictException();
    }
    if (result.status === 'MEMBER_NOT_ACTIVE') {
      throw new MemberNotActiveException();
    }
    return toExpenseView(result.expense);
  }
}
