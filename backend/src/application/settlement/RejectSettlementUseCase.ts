import { parseVersion } from '../expense/expenseRequest';
import { discardPendingSettlement } from './discardPendingSettlement';
import { canConfirmSettlement, SettlementView } from './SettlementView';
import { SettlementWriteCommand, SettlementWrites } from './SettlementWrites';

export class RejectSettlementUseCase {
  constructor(private readonly writes: SettlementWrites) {}

  execute(
    command: SettlementWriteCommand & { settlementId: string; ifMatch: string | undefined },
  ): Promise<SettlementView> {
    return this.writes.execute(command, ({ memberGroup, settlements }) => {
      const version = parseVersion(command.ifMatch);
      const fingerprint = JSON.stringify([
        'reject',
        command.groupId,
        command.settlementId,
        version,
      ]);
      return {
        fingerprint,
        resultStatus: 'REJECTED',
        prepare: () =>
          discardPendingSettlement(
            settlements.find(({ id }) => id === command.settlementId),
            version,
            'REJECTED',
            (settlement) => canConfirmSettlement(settlement, command.actor.userId, memberGroup),
          ),
      };
    });
  }
}
