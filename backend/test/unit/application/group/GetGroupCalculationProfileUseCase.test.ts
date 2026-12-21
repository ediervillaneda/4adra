import { describe, it, expect } from 'vitest';
import { GetGroupCalculationProfileUseCase } from '../../../../src/application/group/GetGroupCalculationProfileUseCase';
import { Group } from '../../../../src/domain/group/Group';
import { GroupNotFoundException } from '../../../../src/domain/group/errors';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { UserId } from '../../../../src/domain/user/UserId';
import { Email } from '../../../../src/domain/user/Email';
import { AuthenticatedActor } from '../../../../src/domain/auth/AuthenticatedActor';
import { InMemoryGroupRepository } from '../../../support/InMemoryGroupRepository';
import { InMemoryCalculationProfileRepository } from '../../../support/InMemoryCalculationProfileRepository';

const CREATED = new Date('2026-11-12T15:00:00.000Z');
const actor: AuthenticatedActor = {
  userId: UserId.fromString('usr_ana'),
  email: Email.fromString('ana@example.com'),
  displayName: 'Ana Pérez',
  photoUrl: null,
};

/** El perfil publicado con el que nace todo grupo (migración 0006). */
const DEFAULT_PROFILE = {
  id: 'default',
  version: 1,
  name: 'Predeterminado',
  splitStrategy: 'EQUAL',
  balanceStrategy: 'CLASSIC',
  settlementStrategy: 'MINIMUM_TRANSACTIONS',
  currencyStrategy: 'HISTORIC_RATE',
  roundingStrategy: 'HALF_EVEN',
};

function groupWithMember(
  role: 'OWNER' | 'ADMINISTRATOR' | 'MEMBER' | 'READ_ONLY',
  options: { archived?: boolean; membershipStatus?: 'ACTIVE' | 'REMOVED' } = {},
): InMemoryGroupRepository {
  const groups = new InMemoryGroupRepository();
  const created = Group.create(
    GroupId.fromString('grp_casa'),
    { name: 'Casa', description: null, defaultCurrency: 'COP' },
    UserId.fromString('usr_klara'),
    CREATED,
  );
  const casa = options.archived === true ? created.archive(CREATED) : created;
  groups.seedMembership(casa, {
    groupId: 'grp_casa',
    userId: 'usr_ana',
    role,
    status: options.membershipStatus ?? 'ACTIVE',
  });
  return groups;
}

describe('GetGroupCalculationProfileUseCase', () => {
  it('shouldReturnTheGroupProfileWithItsRulesToAnActiveMember', async () => {
    const useCase = new GetGroupCalculationProfileUseCase(
      groupWithMember('MEMBER'),
      new InMemoryCalculationProfileRepository([DEFAULT_PROFILE]),
    );

    const profile = await useCase.execute({ actor, groupId: 'grp_casa' });

    expect(profile).toEqual(DEFAULT_PROFILE);
  });

  it('shouldReturnTheProfileToAReadOnlyMemberOfAnArchivedGroup', async () => {
    const useCase = new GetGroupCalculationProfileUseCase(
      groupWithMember('READ_ONLY', { archived: true }),
      new InMemoryCalculationProfileRepository([DEFAULT_PROFILE]),
    );

    const profile = await useCase.execute({ actor, groupId: 'grp_casa' });

    expect(profile).toEqual(DEFAULT_PROFILE);
  });

  it('shouldRejectANonMemberOrAnUnknownGroupAsGroupNotFound', async () => {
    const profiles = new InMemoryCalculationProfileRepository([DEFAULT_PROFILE]);

    await expect(
      new GetGroupCalculationProfileUseCase(
        groupWithMember('MEMBER', { membershipStatus: 'REMOVED' }),
        profiles,
      ).execute({ actor, groupId: 'grp_casa' }),
    ).rejects.toBeInstanceOf(GroupNotFoundException);
    await expect(
      new GetGroupCalculationProfileUseCase(new InMemoryGroupRepository(), profiles).execute({
        actor,
        groupId: 'grp_inexistente',
      }),
    ).rejects.toBeInstanceOf(GroupNotFoundException);
  });
});
