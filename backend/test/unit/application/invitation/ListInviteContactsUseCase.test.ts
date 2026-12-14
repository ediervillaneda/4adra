import { describe, it, expect } from 'vitest';
import { ListInviteContactsUseCase } from '../../../../src/application/invitation/ListInviteContactsUseCase';
import { Group } from '../../../../src/domain/group/Group';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { MemberRole } from '../../../../src/domain/group/MemberRole';
import { User } from '../../../../src/domain/user/User';
import { UserId } from '../../../../src/domain/user/UserId';
import { Email } from '../../../../src/domain/user/Email';
import { AuthenticatedActor } from '../../../../src/domain/auth/AuthenticatedActor';
import { InMemoryGroupRepository } from '../../../support/InMemoryGroupRepository';
import { InMemoryUserRepository } from '../../../support/InMemoryUserRepository';

const CREATED = new Date('2026-11-12T15:00:00.000Z');
const actor: AuthenticatedActor = {
  userId: UserId.fromString('usr_zoe'),
  email: Email.fromString('usr_zoe@example.com'),
  displayName: 'Zoe',
  photoUrl: null,
};

type Member = [id: string, role: MemberRole, status?: 'REMOVED'];

function scenario(
  memberships: Record<string, Member[]>,
  disabled: string[] = [],
): InMemoryGroupRepository {
  const users = new InMemoryUserRepository();
  const groups = new InMemoryGroupRepository(users);
  for (const [groupId, members] of Object.entries(memberships)) {
    const group = Group.create(
      GroupId.fromString(groupId),
      { name: groupId, description: null, defaultCurrency: 'COP' },
      actor.userId,
      CREATED,
    );
    for (const [id, role, status] of members) {
      users.seed(
        User.create({
          id: UserId.fromString(id),
          displayName: id.replace('usr_', ''),
          email: Email.fromString(`${id}@example.com`),
          photoUrl: null,
          preferredCurrency: 'COP',
          language: 'es',
          timeZone: 'America/Bogota',
          status: disabled.includes(id) ? 'DISABLED' : 'ACTIVE',
          createdAt: CREATED,
          updatedAt: CREATED,
        }),
      );
      groups.seedMembership(group, { groupId, userId: id, role, status: status ?? 'ACTIVE' });
    }
  }
  return groups;
}

const everyoneAllowed = { isAllowed: (): Promise<boolean> => Promise.resolve(true) };

describe('ListInviteContactsUseCase', () => {
  it('shouldSuggestPeopleFromMyGroupsOnceSortedByName', async () => {
    const groups = scenario(
      {
        grp_actual: [
          ['usr_zoe', 'OWNER'],
          ['usr_yaen', 'MEMBER'],
        ],
        grp_viaje: [
          ['usr_zoe', 'MEMBER'],
          ['usr_beto', 'OWNER'],
          ['usr_ana', 'MEMBER'],
          ['usr_yaen', 'MEMBER'],
          ['usr_ido', 'MEMBER', 'REMOVED'],
          ['usr_off', 'MEMBER'],
        ],
        grp_casa: [
          ['usr_zoe', 'MEMBER'],
          ['usr_ana', 'OWNER'],
        ],
        grp_ajeno: [['usr_klara', 'OWNER']],
        grp_dejado: [
          ['usr_zoe', 'MEMBER', 'REMOVED'],
          ['usr_omar', 'OWNER'],
        ],
      },
      ['usr_off'],
    );

    const contacts = await new ListInviteContactsUseCase(groups, everyoneAllowed).execute({
      actor,
      groupId: 'grp_actual',
    });

    expect(contacts).toEqual([
      { displayName: 'ana', email: 'usr_ana@example.com' },
      { displayName: 'beto', email: 'usr_beto@example.com' },
    ]);
  });

  it('shouldSkipEmailsNoLongerInTheAllowlist', async () => {
    const groups = scenario({
      grp_actual: [['usr_zoe', 'OWNER']],
      grp_viaje: [
        ['usr_zoe', 'MEMBER'],
        ['usr_ana', 'OWNER'],
      ],
    });
    const nobody = { isAllowed: (): Promise<boolean> => Promise.resolve(false) };

    await expect(
      new ListInviteContactsUseCase(groups, nobody).execute({ actor, groupId: 'grp_actual' }),
    ).resolves.toEqual([]);
  });

  it('shouldOnlyAnswerThoseWhoCanInvite', async () => {
    const groups = scenario({ grp_actual: [['usr_zoe', 'MEMBER']] });
    const useCase = new ListInviteContactsUseCase(groups, everyoneAllowed);

    await expect(useCase.execute({ actor, groupId: 'grp_actual' })).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
    await expect(useCase.execute({ actor, groupId: 'grp_no_existe' })).rejects.toMatchObject({
      code: 'GROUP_NOT_FOUND',
    });
  });
});
