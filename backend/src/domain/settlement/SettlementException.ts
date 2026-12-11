import { DomainError } from '../errors/DomainError';

const MESSAGES = {
  INVALID_SETTLEMENT_AMOUNT: 'Escribe un monto positivo válido en la moneda del grupo.',
  SELF_SETTLEMENT: 'No puedes registrar un pago a la misma persona que lo envía.',
  SETTLEMENT_AMOUNT_EXCEEDS_DEBT:
    'El pago supera la deuda de quien paga o el saldo a favor de quien recibe.',
  SETTLEMENT_NOT_FOUND: 'Pago no encontrado.',
  INVALID_SETTLEMENT_STATE: 'El pago ya no está pendiente.',
  STALE_VERSION: 'El pago o los balances cambiaron. Vuelve a consultar el historial.',
} as const;

export class SettlementException extends DomainError {
  constructor(readonly code: keyof typeof MESSAGES) {
    super(MESSAGES[code]);
  }
}
