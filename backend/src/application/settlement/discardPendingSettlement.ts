import { PermissionDeniedException } from '../../domain/group/errors';
import { Settlement } from '../../domain/settlement/Settlement';
import { SettlementException } from '../../domain/settlement/SettlementException';

export function discardPendingSettlement(
  settlement: Settlement | undefined,
  version: number,
  status: 'CANCELLED' | 'REJECTED',
  isAllowed: (settlement: Settlement) => boolean,
): Settlement {
  if (!settlement) throw new SettlementException('SETTLEMENT_NOT_FOUND');
  if (!isAllowed(settlement)) throw new PermissionDeniedException();
  if (settlement.version !== version) throw new SettlementException('STALE_VERSION');
  if (settlement.status !== 'PENDING') throw new SettlementException('INVALID_SETTLEMENT_STATE');
  return { ...settlement, version: version + 1, status };
}
