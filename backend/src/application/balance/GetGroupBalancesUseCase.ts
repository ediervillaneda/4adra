import { BalanceRevision } from '../../domain/balance/BalanceRevision';
import { Expense } from '../../domain/expense/Expense';
import { Settlement } from '../../domain/settlement/Settlement';
import { SettlementRepository } from '../../domain/settlement/SettlementRepository';
import { CalculationProfileRef } from '../../domain/calculation/CalculationProfile';
import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { BalanceStrategy, MemberBalance } from '../../domain/balance/BalanceStrategy';
import { ExpenseRepository } from '../../domain/expense/ExpenseRepository';
import { GroupNotFoundException } from '../../domain/group/errors';
import { GroupId } from '../../domain/group/GroupId';
import { Money } from '../../domain/money/Money';
import { GroupMember, GroupRepository, MemberGroup } from '../../domain/group/GroupRepository';

interface GroupBalanceSnapshot {
  memberGroup: MemberGroup;
  members: GroupMember[];
  expenses: Expense[];
  settlements: Settlement[];
  currency: string;
  calculationProfile: CalculationProfileRef;
  calculatedAt: string;
  balances: MemberBalance[];
}

export interface GroupBalancesView {
  groupId: string;
  currency: string;
  calculatedAt: string;
  /** El balance se calcula en cada consulta (ADR-020), así que nunca está desactualizado. */
  isDirty: false;
  /** Suma de los gastos activos; los eliminados y los pagos no cuentan. */
  totalExpenses: string;
  members: {
    userId: string;
    paid: string;
    consumed: string;
    sent: string;
    received: string;
    balance: string;
  }[];
}

/**
 * Balance del grupo calculado desde sus gastos activos y pagos confirmados, para cualquier miembro activo (también
 * ReadOnly y en un grupo archivado).
 */
export class GetGroupBalancesUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly expenseRepository: ExpenseRepository,
    private readonly balanceStrategy: BalanceStrategy,
    private readonly now: () => Date,
    private readonly settlementRepository: Pick<SettlementRepository, 'list'>,
  ) {}

  async execute(command: {
    actor: AuthenticatedActor;
    groupId: string;
  }): Promise<GroupBalancesView> {
    const { currency, calculatedAt, balances, expenses } = await this.calculate(command);
    return {
      groupId: command.groupId,
      currency,
      calculatedAt,
      isDirty: false,
      totalExpenses: expenses
        .reduce((total, { amount }) => total.plus(amount), Money.zero(currency))
        .toString(),
      members: balances.map(({ userId, paid, consumed, sent, received, balance }) => ({
        userId: userId.toString(),
        paid: paid.toString(),
        consumed: consumed.toString(),
        sent: sent.toString(),
        received: received.toString(),
        balance: balance.toString(),
      })),
    };
  }

  async calculate(command: {
    actor: AuthenticatedActor;
    groupId: string;
  }): Promise<GroupBalanceSnapshot> {
    const groupId = GroupId.fromString(command.groupId);
    const memberGroup = await this.groupRepository.findForMember(groupId, command.actor.userId);
    if (memberGroup === null) {
      throw new GroupNotFoundException();
    }
    return this.calculateForMember(memberGroup);
  }

  async calculateForMember(memberGroup: MemberGroup): Promise<GroupBalanceSnapshot> {
    const groupId = memberGroup.group.id;
    const currency = memberGroup.group.defaultCurrency;
    const [members, expenses, settlements] = await Promise.all([
      this.groupRepository.listActiveMembers(groupId),
      this.expenseRepository.listActive(groupId),
      this.settlementRepository.list(groupId),
    ]);
    const balances = this.balanceStrategy.calculate(
      currency,
      members.map(({ userId }) => userId),
      expenses,
      settlements,
    );
    return {
      currency,
      memberGroup,
      members,
      expenses,
      settlements,
      calculationProfile: memberGroup.group.calculationProfile,
      calculatedAt: this.now().toISOString(),
      balances,
    };
  }
}

export function balanceRevision({ expenses, settlements }: GroupBalanceSnapshot): BalanceRevision {
  return {
    expenses: expenses
      .map(({ id, version }) => [id.toString(), version] as const)
      .sort(([left], [right]) => (left < right ? -1 : Number(left > right))),
    confirmedSettlements: settlements
      .filter(({ status }) => status === 'CONFIRMED')
      .map(({ id }) => id)
      .sort((left, right) => (left < right ? -1 : Number(left > right))),
  };
}
