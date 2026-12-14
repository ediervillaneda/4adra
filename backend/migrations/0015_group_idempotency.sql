-- Un reintento de "crear grupo" con la misma Idempotency-Key devuelve el grupo ya creado. Los
-- grupos anteriores y los clientes sin clave quedan en NULL, que no choca con el índice único.
ALTER TABLE groups ADD COLUMN idempotency_key TEXT;
ALTER TABLE groups ADD COLUMN request_fingerprint TEXT;
CREATE UNIQUE INDEX idx_groups_idempotency ON groups (created_by, idempotency_key);
