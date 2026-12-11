import { PermissionDeniedException } from '../../domain/group/errors';
import { Settlement } from '../../domain/settlement/Settlement';
import { SettlementException } from '../../domain/settlement/SettlementException';
import { parseVersion } from '../expense/expenseRequest';
import { canConfirmSettlement, SettlementView } from './SettlementView';
import { SettlementWriteCommand, SettlementWrites } from './SettlementWrites';

export class ConfirmSettlementUseCase {
  constructor(
    private readonly writes: SettlementWrites,
    private readonly now: () => Date,
  ) {}

  execute(
    command: SettlementWriteCommand & { settlementId: string; ifMatch: string | undefined },
  ): Promise<SettlementView> {
    return this.writes.execute(command, ({ memberGroup, settlements }) => {
      const version = parseVersion(command.ifMatch);
      const fingerprint = JSON.stringify([
        'confirm',
        command.groupId,
        command.settlementId,
        version,
      ]);
      return {
        fingerprint,
        resultStatus: 'CONFIRMED',
        prepare: (): Settlement => {
          const settlement = settlements.find(({ id }) => id === command.settlementId);
          if (!settlement) throw new SettlementException('SETTLEMENT_NOT_FOUND');
          if (!canConfirmSettlement(settlement, command.actor.userId, memberGroup)) {
            throw new PermissionDeniedException();
          }
          if (settlement.version !== version) throw new SettlementException('STALE_VERSION');
          if (settlement.status !== 'PENDING')
            throw new SettlementException('INVALID_SETTLEMENT_STATE');
          return {
            ...settlement,
            version: version + 1,
            status: 'CONFIRMED',
            confirmedAt: this.now().toISOString(),
          };
        },
      };
    });
  }
}
