import { PermissionDeniedException } from '../../domain/group/errors';
import { reverseSettlement } from '../../domain/settlement/reverseSettlement';
import { Settlement } from '../../domain/settlement/Settlement';
import { SettlementException } from '../../domain/settlement/SettlementException';
import { parseVersion } from '../expense/expenseRequest';
import { canConfirmSettlement, SettlementView } from './SettlementView';
import { SettlementWriteCommand, SettlementWrites } from './SettlementWrites';

/** Anula un pago confirmado. Pueden hacerlo los mismos que confirman. */
export class VoidSettlementUseCase {
  constructor(
    private readonly writes: SettlementWrites,
    private readonly generateId: () => string,
    private readonly now: () => Date,
  ) {}

  execute(
    command: SettlementWriteCommand & { settlementId: string; ifMatch: string | undefined },
  ): Promise<SettlementView> {
    return this.writes.execute(command, ({ memberGroup, members, settlements }) => {
      const version = parseVersion(command.ifMatch);
      return {
        fingerprint: JSON.stringify(['void', command.groupId, command.settlementId, version]),
        resultStatus: 'CONFIRMED',
        prepare: (): Settlement => {
          const original = settlements.find(({ id }) => id === command.settlementId);
          if (!original) throw new SettlementException('SETTLEMENT_NOT_FOUND');
          if (!canConfirmSettlement(original, command.actor.userId, memberGroup)) {
            throw new PermissionDeniedException();
          }
          if (original.version !== version) throw new SettlementException('STALE_VERSION');
          const active = [original.fromUser, original.toUser].every((person) =>
            members.some(({ userId }) => userId.equals(person)),
          );
          if (!active) throw new SettlementException('SETTLEMENT_NOT_VOIDABLE');
          return reverseSettlement(
            original,
            settlements,
            this.generateId(),
            this.now().toISOString(),
          );
        },
      };
    });
  }
}
