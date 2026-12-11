import { parseVersion } from '../expense/expenseRequest';
import { discardPendingSettlement } from './discardPendingSettlement';
import { canCancelSettlement, SettlementView } from './SettlementView';
import { SettlementWriteCommand, SettlementWrites } from './SettlementWrites';

export class CancelSettlementUseCase {
  constructor(private readonly writes: SettlementWrites) {}

  execute(
    command: SettlementWriteCommand & { settlementId: string; ifMatch: string | undefined },
  ): Promise<SettlementView> {
    return this.writes.execute(command, ({ memberGroup, members, settlements }) => {
      const version = parseVersion(command.ifMatch);
      const fingerprint = JSON.stringify([
        'cancel',
        command.groupId,
        command.settlementId,
        version,
      ]);
      return {
        fingerprint,
        resultStatus: 'CANCELLED',
        prepare: () =>
          discardPendingSettlement(
            settlements.find(({ id }) => id === command.settlementId),
            version,
            'CANCELLED',
            (settlement) =>
              canCancelSettlement(settlement, command.actor.userId, memberGroup, members),
          ),
      };
    });
  }
}
