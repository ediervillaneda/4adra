import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { GroupNotFoundException } from '../../domain/group/errors';
import { GroupId } from '../../domain/group/GroupId';
import { GroupRepository } from '../../domain/group/GroupRepository';
import { SettlementRepository } from '../../domain/settlement/SettlementRepository';
import { SettlementView, toSettlementView } from './SettlementView';

export class ListSettlementsUseCase {
  constructor(
    private readonly groups: GroupRepository,
    private readonly settlements: SettlementRepository,
  ) {}

  async execute({
    actor,
    groupId,
  }: {
    actor: AuthenticatedActor;
    groupId: string;
  }): Promise<SettlementView[]> {
    const id = GroupId.fromString(groupId);
    const group = await this.groups.findForMember(id, actor.userId);
    if (!group) throw new GroupNotFoundException();
    const [payments, members] = await Promise.all([
      this.settlements.list(id),
      this.groups.listActiveMembers(id),
    ]);
    return payments.map((payment) =>
      toSettlementView(payment, actor.userId, group, members, payments),
    );
  }
}
