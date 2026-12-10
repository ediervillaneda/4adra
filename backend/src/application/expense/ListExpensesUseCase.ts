import { ValidationException } from '../../domain/errors/ValidationException';
import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { ExpenseRepository } from '../../domain/expense/ExpenseRepository';
import { GroupNotFoundException } from '../../domain/group/errors';
import { GroupId } from '../../domain/group/GroupId';
import { GroupRepository } from '../../domain/group/GroupRepository';
import { ROLES_THAT_WRITE_EXPENSES } from '../../domain/group/MemberRole';
import { findGroupWhereActorHasRole } from '../group/findGroupWhereActorHasRole';
import { ExpenseView, toExpenseView } from './ExpenseView';

/** Lista gastos por estado, del más reciente al más antiguo. */
export class ListExpensesUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly expenseRepository: ExpenseRepository,
  ) {}

  async execute(command: {
    actor: AuthenticatedActor;
    groupId: string;
    status?: string | undefined;
  }): Promise<ExpenseView[]> {
    const groupId = GroupId.fromString(command.groupId);
    if (command.status === 'DELETED') {
      await findGroupWhereActorHasRole(
        this.groupRepository,
        groupId,
        command.actor.userId,
        ROLES_THAT_WRITE_EXPENSES,
      );
      return (await this.expenseRepository.listDeleted(groupId)).map(toExpenseView);
    }
    if (command.status !== undefined && command.status !== 'ACTIVE') {
      throw new ValidationException([{ field: 'status', reason: 'invalid_status' }]);
    }
    if ((await this.groupRepository.findForMember(groupId, command.actor.userId)) === null) {
      throw new GroupNotFoundException();
    }
    return (await this.expenseRepository.listActive(groupId)).map(toExpenseView);
  }
}
