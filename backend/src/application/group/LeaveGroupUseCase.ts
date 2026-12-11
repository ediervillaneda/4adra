import { balanceRevision, GetGroupBalancesUseCase } from '../balance/GetGroupBalancesUseCase';
import { Money } from '../../domain/money/Money';
import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import {
  GroupNotFoundException,
  LastOwnerException,
  MemberHasBalanceException,
  StaleGroupBalanceException,
} from '../../domain/group/errors';
import { GroupId } from '../../domain/group/GroupId';
import { GroupRepository } from '../../domain/group/GroupRepository';
import { GroupMemberView, toGroupMemberView } from './toGroupMemberView';

export interface LeaveGroupCommand {
  actor: AuthenticatedActor;
  groupId: string;
}

/** Un miembro al día puede salir del grupo si queda al menos un Owner activo. */
export class LeaveGroupUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly balances: Pick<GetGroupBalancesUseCase, 'calculate'>,
    private readonly now: () => Date,
  ) {}

  async execute(command: LeaveGroupCommand): Promise<GroupMemberView> {
    const groupId = GroupId.fromString(command.groupId);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { actor } = command;
      const snapshot = await this.balances.calculate(command);
      const { memberGroup, members, balances, currency } = snapshot;
      memberGroup.group.ensureActive();
      if (
        memberGroup.role === 'OWNER' &&
        !members.some(({ userId, role }) => role === 'OWNER' && !userId.equals(actor.userId))
      ) {
        throw new LastOwnerException();
      }
      const balance = balances.find(({ userId }) => userId.equals(actor.userId))?.balance;
      if (balance && !balance.equals(Money.zero(currency))) {
        throw new MemberHasBalanceException();
      }
      const result = await this.groupRepository.leaveGroup(
        groupId,
        actor.userId,
        this.now(),
        balanceRevision(snapshot),
      );
      if (result.status === 'NOT_MEMBER') {
        throw new GroupNotFoundException();
      }
      if (result.status === 'LAST_OWNER') {
        throw new LastOwnerException();
      }
      if (result.status === 'LEFT') {
        return toGroupMemberView(result.member);
      }
    }
    throw new StaleGroupBalanceException();
  }
}
