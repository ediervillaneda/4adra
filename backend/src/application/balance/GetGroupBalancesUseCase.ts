import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { BalanceStrategy } from '../../domain/balance/BalanceStrategy';
import { ExpenseRepository } from '../../domain/expense/ExpenseRepository';
import { GroupNotFoundException } from '../../domain/group/errors';
import { GroupId } from '../../domain/group/GroupId';
import { GroupRepository } from '../../domain/group/GroupRepository';

export interface GroupBalancesView {
  groupId: string;
  currency: string;
  calculatedAt: string;
  /** El balance se calcula en cada consulta (ADR-020), así que nunca está desactualizado. */
  isDirty: false;
  members: { userId: string; paid: string; consumed: string; balance: string }[];
}

/**
 * Balance del grupo calculado desde sus gastos activos, para cualquier miembro activo (también
 * ReadOnly y en un grupo archivado).
 */
export class GetGroupBalancesUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly expenseRepository: ExpenseRepository,
    private readonly balanceStrategy: BalanceStrategy,
    private readonly now: () => Date,
  ) {}

  async execute(command: {
    actor: AuthenticatedActor;
    groupId: string;
  }): Promise<GroupBalancesView> {
    const groupId = GroupId.fromString(command.groupId);
    const memberGroup = await this.groupRepository.findForMember(groupId, command.actor.userId);
    if (memberGroup === null) {
      throw new GroupNotFoundException();
    }
    const currency = memberGroup.group.defaultCurrency;
    const members = await this.groupRepository.listActiveMembers(groupId);
    const balances = this.balanceStrategy.calculate(
      currency,
      members.map(({ userId }) => userId),
      await this.expenseRepository.listActive(groupId),
    );
    return {
      groupId: command.groupId,
      currency,
      calculatedAt: this.now().toISOString(),
      isDirty: false,
      members: balances.map(({ userId, paid, consumed, balance }) => ({
        userId: userId.toString(),
        paid: paid.toString(),
        consumed: consumed.toString(),
        balance: balance.toString(),
      })),
    };
  }
}
