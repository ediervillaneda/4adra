-- Copiar ambas tablas antes de eliminar la FK antigua. Así la transacción
-- conserva la integridad referencial incluso con mutaciones preexistentes.
CREATE TABLE settlements_next (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE RESTRICT,
  from_user TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  to_user TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount TEXT NOT NULL,
  currency TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'CANCELLED', 'REJECTED')),
  version INTEGER NOT NULL CHECK (version >= 1),
  created_at TEXT NOT NULL,
  confirmed_at TEXT,
  CHECK (from_user <> to_user)
);

CREATE TABLE settlement_mutations_next (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  settlement_id TEXT NOT NULL REFERENCES settlements_next(id) DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (actor_id, idempotency_key)
);

INSERT INTO settlements_next (id, group_id, from_user, to_user, amount, currency, note, status, version, created_at, confirmed_at)
SELECT id, group_id, from_user, to_user, amount, currency, note, status, version, created_at, confirmed_at
FROM settlements;

INSERT INTO settlement_mutations_next (id, actor_id, idempotency_key, fingerprint, settlement_id)
SELECT id, actor_id, idempotency_key, fingerprint, settlement_id
FROM settlement_mutations;

DROP TABLE settlement_mutations;
DROP TABLE settlements;
ALTER TABLE settlements_next RENAME TO settlements;
ALTER TABLE settlement_mutations_next RENAME TO settlement_mutations;

CREATE INDEX idx_settlements_history ON settlements (group_id, created_at DESC, id);
CREATE INDEX idx_settlements_status ON settlements (group_id, status, id);
