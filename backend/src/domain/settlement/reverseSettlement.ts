import { Settlement } from './Settlement';
import { SettlementException } from './SettlementException';

/** Se puede anular un pago confirmado, una sola vez, y una anulación no se anula. */
export function isVoidable(settlement: Settlement, payments: readonly Settlement[]): boolean {
  return (
    settlement.status === 'CONFIRMED' &&
    settlement.reversesId === undefined &&
    !payments.some(({ reversesId }) => reversesId === settlement.id)
  );
}

/**
 * El pago inverso, ya confirmado, por el mismo monto (ADR-023). Es la excepción a "solo se pagan
 * deudas existentes": devuelve la deuda que el original había descontado.
 */
export function reverseSettlement(
  original: Settlement,
  payments: readonly Settlement[],
  id: string,
  at: string,
): Settlement {
  if (!isVoidable(original, payments)) {
    throw new SettlementException('SETTLEMENT_NOT_VOIDABLE');
  }
  return {
    id,
    groupId: original.groupId,
    fromUser: original.toUser,
    toUser: original.fromUser,
    amount: original.amount,
    note: null,
    status: 'CONFIRMED',
    version: 1,
    createdAt: at,
    confirmedAt: at,
    reversesId: original.id,
  };
}
