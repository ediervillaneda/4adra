-- Anulación de un pago confirmado (ADR-023): un pago inverso que apunta al original. El índice
-- único impide anular dos veces el mismo pago.
ALTER TABLE settlements ADD COLUMN reverses_id TEXT REFERENCES settlements(id);
CREATE UNIQUE INDEX idx_settlements_reverses ON settlements (reverses_id)
  WHERE reverses_id IS NOT NULL;
