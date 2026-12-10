import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { ExpenseNotFoundException } from '../../domain/expense/errors';
import { ExpenseId } from '../../domain/expense/ExpenseId';
import { ExpenseRepository } from '../../domain/expense/ExpenseRepository';
import { GroupNotFoundException } from '../../domain/group/errors';
import { GroupId } from '../../domain/group/GroupId';
import { GroupRepository } from '../../domain/group/GroupRepository';
import { ExpenseView, toExpenseView } from './ExpenseView';

/** Un gasto activo del grupo con su reparto, para cualquier miembro activo. */
export class GetExpenseUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly expenseRepository: ExpenseRepository,
  ) {}

  async execute(command: {
    actor: AuthenticatedActor;
    groupId: string;
    expenseId: string;
  }): Promise<ExpenseView> {
    const groupId = GroupId.fromString(command.groupId);
    if ((await this.groupRepository.findForMember(groupId, command.actor.userId)) === null) {
      throw new GroupNotFoundException();
    }
    // Un id en blanco (`/expenses/%20`) no es de ningún gasto.
    const expense =
      command.expenseId.trim() === ''
        ? null
        : await this.expenseRepository.findActive(groupId, ExpenseId.fromString(command.expenseId));
    if (expense === null) {
      throw new ExpenseNotFoundException();
    }
    return toExpenseView(expense);
  }
}
