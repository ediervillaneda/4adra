import { BalanceMember, GroupMember, Settlement } from './api';
import { TEXTS } from './texts';

export type SettlementPerson = Pick<GroupMember, 'userId' | 'displayName'>;

export function settlementPeople(
  members: readonly SettlementPerson[],
  balances: readonly Pick<BalanceMember, 'userId'>[],
  payments: readonly Pick<Settlement, 'fromUser' | 'toUser'>[],
): SettlementPerson[] {
  const active = new Set(members.map(({ userId }) => userId));
  const userIds = [
    ...balances.map(({ userId }) => userId),
    ...payments.flatMap(({ fromUser, toUser }) => [fromUser, toUser]),
  ];
  const former = [...new Set(userIds)]
    .filter((id) => !active.has(id))
    .sort((left, right) => (left < right ? -1 : Number(left > right)));
  return [
    ...members,
    ...former.map((userId, index) => ({
      userId,
      displayName:
        former.length === 1
          ? TEXTS.expenses.formerMember
          : TEXTS.expenses.numberedFormerMember(index + 1),
    })),
  ];
}
