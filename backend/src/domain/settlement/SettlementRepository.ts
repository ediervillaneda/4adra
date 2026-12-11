import { GroupId } from '../group/GroupId';
import { MemberRole } from '../group/MemberRole';
import { UserId } from '../user/UserId';
import { Settlement } from './Settlement';

export interface SettlementMutation {
  id: string;
  settlement: Settlement;
  actorId: UserId;
  actorRole: MemberRole;
  debtorIsActive: boolean;
  key: string;
  fingerprint: string;
  requestId: string;
  occurredAt: string;
  expenses: readonly (readonly [string, number])[];
  confirmedSettlements: readonly string[];
}

export interface SettlementRepository {
  list(groupId: GroupId): Promise<Settlement[]>;
  findMutation(
    actorId: UserId,
    key: string,
  ): Promise<{ fingerprint: string; settlementId: string } | null>;
  save(mutation: SettlementMutation): Promise<boolean>;
}
