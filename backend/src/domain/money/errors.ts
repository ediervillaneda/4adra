import { DomainError } from '../errors/DomainError';

/** Monto no positivo, no decimal o con más decimales de los que admite la moneda. */
export class InvalidAmountException extends DomainError {
  readonly code = 'INVALID_AMOUNT';

  constructor() {
    super('El monto debe ser positivo y tener los decimales que admite la moneda.');
  }
}

/**
 * Moneda distinta de la base del grupo, tasa distinta de 1 (todavía no hay multimoneda) u operación
 * entre montos de monedas distintas.
 */
export class CurrencyMismatchException extends DomainError {
  readonly code = 'CURRENCY_MISMATCH';

  constructor() {
    super('El gasto debe ir en la moneda base del grupo, sin tasa de cambio.');
  }
}
