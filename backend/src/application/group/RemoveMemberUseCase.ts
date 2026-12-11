import { balanceRevision, GetGroupBalancesUseCase } from '../balance/GetGroupBalancesUseCase';
import { Money } from '../../domain/money/Money';
import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { canRemove } from '../../domain/group/canRemove';
import {
  CannotRemoveSelfException,
  MemberNotFoundException,
  MemberHasBalanceException,
  StaleGroupBalanceException,
  PermissionDeniedException,
} from '../../domain/group/errors';
import { GroupId } from '../../domain/group/GroupId';
import { GroupRepository } from '../../domain/group/GroupRepository';
import { GroupMemberView, toGroupMemberView } from './toGroupMemberView';

export interface RemoveMemberCommand {
  actor: AuthenticatedActor;
  groupId: string;
  userId: string;
}

/**
 * Owner o Administrator remueve a un miembro activo al día según `canRemove`.
 * Para salir del grupo, el actor usa LeaveGroupUseCase.
 */
export class RemoveMemberUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly balances: Pick<GetGroupBalancesUseCase, 'calculate'>,
    private readonly now: () => Date,
  ) {}

  async execute(command: RemoveMemberCommand): Promise<GroupMemberView> {
    const groupId = GroupId.fromString(command.groupId);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const snapshot = await this.balances.calculate(command);
      const { memberGroup, members, balances, currency } = snapshot;
      memberGroup.group.ensureActive();
      if (command.userId === command.actor.userId.toString()) {
        throw new CannotRemoveSelfException();
      }
      const target = members.find((member) => member.userId.toString() === command.userId);
      if (target === undefined) {
        throw new MemberNotFoundException();
      }
      if (!canRemove(memberGroup.role, target.role)) {
        throw new PermissionDeniedException();
      }
      const balance = balances.find(({ userId }) => userId.equals(target.userId))?.balance;
      if (balance && !balance.equals(Money.zero(currency))) {
        throw new MemberHasBalanceException();
      }
      const result = await this.groupRepository.removeMember(
        groupId,
        command.actor.userId,
        target.userId,
        this.now(),
        balanceRevision(snapshot),
      );
      if (result.status === 'PERMISSION_DENIED') {
        throw new PermissionDeniedException();
      }
      if (result.status === 'MEMBER_NOT_FOUND') {
        throw new MemberNotFoundException();
      }
      if (result.status === 'REMOVED') {
        return toGroupMemberView(result.member);
      }
    }
    throw new StaleGroupBalanceException();
  }
}
