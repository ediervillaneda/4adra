-- Estado anterior de cada gasto editado, con sus repartos y la identidad del pedido.
CREATE TABLE expense_revisions (
  id TEXT PRIMARY KEY NOT NULL,
  expense_id TEXT NOT NULL REFERENCES expenses (id) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  edited_at TEXT NOT NULL,
  replaced_version INTEGER NOT NULL CHECK (replaced_version >= 1),
  idempotency_key TEXT NOT NULL,
  request_fingerprint TEXT NOT NULL,
  previous_expense TEXT NOT NULL CHECK (json_valid(previous_expense)),
  previous_splits TEXT NOT NULL CHECK (json_valid(previous_splits)),
  UNIQUE (expense_id, replaced_version),
  UNIQUE (actor_id, idempotency_key)
);

CREATE TRIGGER expense_revisions_no_update
BEFORE UPDATE ON expense_revisions
BEGIN
  SELECT RAISE(ABORT, 'El historial de gastos es inmutable.');
END;

CREATE TRIGGER expense_revisions_no_delete
BEFORE DELETE ON expense_revisions
BEGIN
  SELECT RAISE(ABORT, 'El historial de gastos es inmutable.');
END;
