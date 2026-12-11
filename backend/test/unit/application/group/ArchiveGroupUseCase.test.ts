import { describe, it, expect, vi } from 'vitest';
import { ArchiveGroupUseCase } from '../../../../src/application/group/ArchiveGroupUseCase';
import { GroupId } from '../../../../src/domain/group/GroupId';
import {
  GroupNotFoundException,
  PermissionDeniedException,
} from '../../../../src/domain/group/errors';
import { NOW, invitationScenario, juan } from '../../../support/invitationScenario';
import { ana } from '../../../support/inviteLinkScenario';

import { settlementScenario } from '../../../support/settlementScenario';

const casa = GroupId.fromString('grp_casa');

describe('ArchiveGroupUseCase', () => {
  it('shouldArchiveTheGroupForEveryMember', async () => {
    const scenario = invitationScenario();
    scenario.joinAs('grp_casa', 'MEMBER');
    const archiveGroup = new ArchiveGroupUseCase(scenario.groups, scenario.balances, () => NOW);

    const view = await archiveGroup.execute({
      actor: ana,
      groupId: 'grp_casa',
      requestId: 'req_1',
    });

    expect(view).toMatchObject({
      id: 'grp_casa',
      name: 'Casa',
      status: 'ARCHIVED',
      role: 'OWNER',
      updatedAt: NOW.toISOString(),
    });
    // Juan sigue siendo miembro y ve el grupo archivado.
    const seen = await scenario.groups.findForMember(casa, juan.userId);
    expect([seen?.group.status, seen?.group.version, seen?.role]).toEqual([
      'ARCHIVED',
      2,
      'MEMBER',
    ]);
  });

  it('shouldKeepTheGroupActiveWhenBalancesAreOutstanding', async () => {
    const { groups, balances, owner, groupId } = await settlementScenario();
    const archiveGroup = new ArchiveGroupUseCase(groups, balances, () => NOW);

    await expect(
      archiveGroup.execute({ actor: owner, groupId, requestId: 'req_1' }),
    ).rejects.toMatchObject({
      code: 'GROUP_HAS_BALANCES',
    });
    expect(groups.groupById(casa)?.status).toBe('ACTIVE');
  });

  it.each([
    ['NOT_MEMBER', 'GROUP_NOT_FOUND', 1],
    ['PERMISSION_DENIED', 'PERMISSION_DENIED', 1],
    ['STALE_BALANCE', 'STALE_VERSION', 3],
  ] as const)('shouldHandleAnArchiveWriteRejectedAs%s', async (status, code, attempts) => {
    const { groups, balances } = invitationScenario();
    const write = vi.spyOn(groups, 'archive').mockResolvedValue({ status });
    const archiveGroup = new ArchiveGroupUseCase(groups, balances, () => NOW);

    await expect(
      archiveGroup.execute({ actor: ana, groupId: 'grp_casa', requestId: 'req_1' }),
    ).rejects.toMatchObject({
      code,
    });
    expect(write).toHaveBeenCalledTimes(attempts);
    expect(groups.groupById(casa)?.status).toBe('ACTIVE');
  });

  it('shouldAnswerTheSameWhenAlreadyArchived', async () => {
    const scenario = invitationScenario();
    const later = new Date('2026-11-14T09:00:00.000Z');
    let now = NOW;
    const archiveGroup = new ArchiveGroupUseCase(scenario.groups, scenario.balances, () => now);
    const first = await archiveGroup.execute({
      actor: ana,
      groupId: 'grp_casa',
      requestId: 'req_1',
    });

    now = later;
    const second = await archiveGroup.execute({
      actor: ana,
      groupId: 'grp_casa',
      requestId: 'req_1',
    });

    expect(second).toEqual(first);
    expect(scenario.groups.groupById(casa)?.version).toBe(2);
  });

  it.each(['ADMINISTRATOR', 'MEMBER', 'READ_ONLY'] as const)(
    'shouldThrowPermissionDeniedAndKeepTheGroupActive (%s)',
    async (role) => {
      const scenario = invitationScenario();
      scenario.joinAs('grp_casa', role);
      const archiveGroup = new ArchiveGroupUseCase(scenario.groups, scenario.balances, () => NOW);

      await expect(
        archiveGroup.execute({ actor: juan, groupId: 'grp_casa', requestId: 'req_1' }),
      ).rejects.toThrow(PermissionDeniedException);
      expect(scenario.groups.groupById(casa)?.status).toBe('ACTIVE');
    },
  );

  it('shouldThrowGroupNotFoundForNonMembers', async () => {
    const scenario = invitationScenario();
    const archiveGroup = new ArchiveGroupUseCase(scenario.groups, scenario.balances, () => NOW);

    await expect(
      archiveGroup.execute({ actor: juan, groupId: 'grp_casa', requestId: 'req_1' }),
    ).rejects.toThrow(GroupNotFoundException);
    expect(scenario.groups.groupById(casa)?.status).toBe('ACTIVE');
  });
});
