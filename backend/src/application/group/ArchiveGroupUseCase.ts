import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import {
  GroupHasBalancesException,
  GroupNotFoundException,
  PermissionDeniedException,
  StaleGroupBalanceException,
} from '../../domain/group/errors';
import { Money } from '../../domain/money/Money';
import { balanceRevision, GetGroupBalancesUseCase } from '../balance/GetGroupBalancesUseCase';
import { GroupId } from '../../domain/group/GroupId';
import { GroupRepository } from '../../domain/group/GroupRepository';
import { GroupSummaryView } from './GroupSummaryView';
import { toGroupSummaryView } from './toGroupSummaryView';

export interface ArchiveGroupCommand {
  actor: AuthenticatedActor;
  groupId: string;
  requestId: string;
}

/**
 * El Owner archiva el grupo, que queda de solo lectura; archivarlo de nuevo responde igual, sin
 * cambios (docs/api/Groups.md).
 */
export class ArchiveGroupUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly balances: Pick<GetGroupBalancesUseCase, 'calculateForMember'>,
    private readonly now: () => Date,
  ) {}

  async execute(command: ArchiveGroupCommand): Promise<GroupSummaryView> {
    const groupId = GroupId.fromString(command.groupId);
    const actorId = command.actor.userId;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const memberGroup = await this.groupRepository.findForMember(groupId, actorId);
      if (memberGroup === null) {
        throw new GroupNotFoundException();
      }
      if (memberGroup.role !== 'OWNER') {
        throw new PermissionDeniedException();
      }
      if (memberGroup.group.status === 'ARCHIVED') {
        return toGroupSummaryView(memberGroup);
      }

      const snapshot = await this.balances.calculateForMember(memberGroup);
      const zero = Money.zero(snapshot.currency);
      if (snapshot.balances.some(({ balance }) => !balance.equals(zero))) {
        throw new GroupHasBalancesException();
      }
      const result = await this.groupRepository.archive(
        groupId,
        actorId,
        this.now(),
        balanceRevision(snapshot),
        command.requestId,
      );
      if (result.status === 'NOT_MEMBER') {
        throw new GroupNotFoundException();
      }
      if (result.status === 'PERMISSION_DENIED') {
        throw new PermissionDeniedException();
      }
      if (result.status === 'ARCHIVED') {
        return toGroupSummaryView(result.memberGroup);
      }
    }
    throw new StaleGroupBalanceException();
  }
}
