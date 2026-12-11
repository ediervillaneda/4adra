CREATE TABLE settlements (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE RESTRICT,
  from_user TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  to_user TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount TEXT NOT NULL,
  currency TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED')),
  version INTEGER NOT NULL CHECK (version >= 1),
  created_at TEXT NOT NULL,
  confirmed_at TEXT,
  CHECK (from_user <> to_user)
);

CREATE INDEX idx_settlements_history ON settlements (group_id, created_at DESC, id);
CREATE INDEX idx_settlements_status ON settlements (group_id, status, id);

CREATE TABLE settlement_mutations (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  settlement_id TEXT NOT NULL REFERENCES settlements(id) DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (actor_id, idempotency_key)
);

-- Las entradas anteriores conservan sus valores nulos.
ALTER TABLE audit_logs ADD COLUMN previous_values TEXT;
ALTER TABLE audit_logs ADD COLUMN new_values TEXT;
