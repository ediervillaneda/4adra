import { PermissionDeniedException } from '../../domain/group/errors';
import { Settlement } from '../../domain/settlement/Settlement';
import { SettlementException } from '../../domain/settlement/SettlementException';
import { parseVersion } from '../expense/expenseRequest';
import { canCancelSettlement, canConfirmSettlement, SettlementView } from './SettlementView';
import { SettlementWriteCommand, SettlementWrites } from './SettlementWrites';

export class DiscardSettlementUseCase {
  constructor(
    private readonly writes: SettlementWrites,
    private readonly action: 'cancel' | 'reject',
  ) {}

  execute(
    command: SettlementWriteCommand & { settlementId: string; ifMatch: string | undefined },
  ): Promise<SettlementView> {
    return this.writes.execute(command, ({ memberGroup, members, settlements }) => {
      const version = parseVersion(command.ifMatch);
      const fingerprint = JSON.stringify([
        this.action,
        command.groupId,
        command.settlementId,
        version,
      ]);
      const resultStatus = this.action === 'cancel' ? 'CANCELLED' : 'REJECTED';
      return {
        fingerprint,
        resultStatus,
        prepare: (): Settlement => {
          const settlement = settlements.find(({ id }) => id === command.settlementId);
          if (!settlement) throw new SettlementException('SETTLEMENT_NOT_FOUND');
          const actor = command.actor.userId;
          const allowed =
            this.action === 'cancel'
              ? canCancelSettlement(settlement, actor, memberGroup, members)
              : canConfirmSettlement(settlement, actor, memberGroup);
          if (!allowed) throw new PermissionDeniedException();
          if (settlement.version !== version) throw new SettlementException('STALE_VERSION');
          if (settlement.status !== 'PENDING')
            throw new SettlementException('INVALID_SETTLEMENT_STATE');
          return { ...settlement, version: version + 1, status: resultStatus };
        },
      };
    });
  }
}
