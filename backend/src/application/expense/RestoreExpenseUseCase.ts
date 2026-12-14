import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { ExpenseId } from '../../domain/expense/ExpenseId';
import { ExpenseRepository } from '../../domain/expense/ExpenseRepository';
import { ExpenseNotFoundException, StaleVersionException } from '../../domain/expense/errors';
import { GroupId } from '../../domain/group/GroupId';
import { GroupRepository } from '../../domain/group/GroupRepository';
import { ROLES_THAT_WRITE_EXPENSES } from '../../domain/group/MemberRole';
import { findGroupWhereActorHasRole } from '../group/findGroupWhereActorHasRole';
import { parseVersion } from './expenseRequest';

export interface RestoreExpenseCommand {
  actor: AuthenticatedActor;
  groupId: string;
  expenseId: string;
  ifMatch: string | undefined;
  requestId: string;
}

export class RestoreExpenseUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly expenseRepository: ExpenseRepository,
    private readonly now: () => Date,
  ) {}

  /** Devuelve si la solicitud cambió el gasto o confirmó que ya estaba activo. */
  async execute(command: RestoreExpenseCommand): Promise<boolean> {
    const groupId = GroupId.fromString(command.groupId);
    const actorId = command.actor.userId;
    const authorize = async (): Promise<void> => {
      await findGroupWhereActorHasRole(
        this.groupRepository,
        groupId,
        actorId,
        ROLES_THAT_WRITE_EXPENSES,
      );
    };
    await authorize();
    const version = parseVersion(command.ifMatch);
    if (command.expenseId.trim() === '') {
      throw new ExpenseNotFoundException();
    }
    const expenseId = ExpenseId.fromString(command.expenseId);
    if (
      await this.expenseRepository.restore({
        groupId,
        expenseId,
        actorId,
        version,
        at: this.now(),
        requestId: command.requestId,
      })
    ) {
      return true;
    }

    // La escritura pudo perder frente a otra restauración o eliminación, edición o cambio de permisos.
    const status = await this.expenseRepository.findStatus(groupId, expenseId);
    await authorize();
    if (status === 'ACTIVE') {
      return false;
    }
    if (status === null) {
      throw new ExpenseNotFoundException();
    }
    throw new StaleVersionException();
  }
}
