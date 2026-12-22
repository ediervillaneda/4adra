import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { CalculationProfile } from '../../domain/calculation/CalculationProfile';
import { CalculationProfileRepository } from '../../domain/calculation/CalculationProfileRepository';
import { GroupNotFoundException } from '../../domain/group/errors';
import { GroupId } from '../../domain/group/GroupId';
import { GroupRepository } from '../../domain/group/GroupRepository';

/** Las reglas de cálculo del grupo, vistas por uno de sus miembros activos (docs/api/Groups.md). */
export class GetGroupCalculationProfileUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly calculationProfileRepository: CalculationProfileRepository,
  ) {}

  async execute(command: {
    actor: AuthenticatedActor;
    groupId: string;
  }): Promise<CalculationProfile> {
    const memberGroup = await this.groupRepository.findForMember(
      GroupId.fromString(command.groupId),
      command.actor.userId,
    );
    if (memberGroup === null) {
      throw new GroupNotFoundException();
    }
    return this.calculationProfileRepository.getPublished(memberGroup.group.calculationProfile);
  }
}
