import { GroupId } from '../group/GroupId';
import { Money } from '../money/Money';
import { UserId } from '../user/UserId';

export interface SettlementTransfer {
  fromUser: UserId;
  toUser: UserId;
  amount: Money;
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'REJECTED';
}

export interface Settlement extends SettlementTransfer {
  id: string;
  groupId: GroupId;
  note: string | null;
  version: number;
  createdAt: string;
  confirmedAt: string | null;
  /** Solo en una anulación: el pago confirmado que deshace. */
  reversesId?: string;
}
