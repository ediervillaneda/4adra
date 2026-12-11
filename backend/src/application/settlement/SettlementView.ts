import { MemberGroup } from '../../domain/group/GroupRepository';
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
}

export function toSettlementView(
  settlement: Settlement,
  actor: UserId,
  group: MemberGroup,
): SettlementView {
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
    canConfirm: settlement.status === 'PENDING' && canConfirmSettlement(settlement, actor, group),
  };
}
