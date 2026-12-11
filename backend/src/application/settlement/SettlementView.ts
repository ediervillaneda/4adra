import { GroupMember, MemberGroup } from '../../domain/group/GroupRepository';
import { Settlement } from '../../domain/settlement/Settlement';
import { UserId } from '../../domain/user/UserId';

export function canConfirmSettlement(
  settlement: Settlement,
  actor: UserId,
  { group, role }: MemberGroup,
): boolean {
  return (
    group.status === 'ACTIVE' &&
    role !== 'READ_ONLY' &&
    !actor.equals(settlement.fromUser) &&
    (actor.equals(settlement.toUser) || role === 'OWNER' || role === 'ADMINISTRATOR')
  );
}

export function canCancelSettlement(
  settlement: Settlement,
  actor: UserId,
  { group, role }: MemberGroup,
  members: readonly GroupMember[],
): boolean {
  if (group.status !== 'ACTIVE' || role === 'READ_ONLY') return false;
  const payerIsActive = members.some(({ userId }) => userId.equals(settlement.fromUser));
  return payerIsActive
    ? actor.equals(settlement.fromUser)
    : actor.equals(settlement.toUser) || role === 'OWNER';
}

export interface SettlementView {
  id: string;
  groupId: string;
  fromUser: string;
  toUser: string;
  amount: string;
  currency: string;
  note: string | null;
  status: Settlement['status'];
  resourceVersion: number;
  createdAt: string;
  confirmedAt: string | null;
  canConfirm: boolean;
  canCancel: boolean;
  canReject: boolean;
}

export function toSettlementView(
  settlement: Settlement,
  actor: UserId,
  group: MemberGroup,
  members: readonly GroupMember[],
): SettlementView {
  const pending = settlement.status === 'PENDING';
  const canConfirm = pending && canConfirmSettlement(settlement, actor, group);
  return {
    id: settlement.id,
    groupId: settlement.groupId.toString(),
    fromUser: settlement.fromUser.toString(),
    toUser: settlement.toUser.toString(),
    amount: settlement.amount.toString(),
    currency: settlement.amount.currency,
    note: settlement.note,
    status: settlement.status,
    resourceVersion: settlement.version,
    createdAt: settlement.createdAt,
    confirmedAt: settlement.confirmedAt,
    canConfirm,
    canCancel: pending && canCancelSettlement(settlement, actor, group, members),
    canReject: canConfirm,
  };
}
