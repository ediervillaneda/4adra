export const LEGACY_SETTLEMENT_ROWS = [
  `INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES
      ('payer', 'Payer', 'payer@example.com', 1, 'now', 'now'),
      ('recipient', 'Recipient', 'recipient@example.com', 1, 'now', 'now')`,
  `INSERT INTO users (id, display_name, email, preferred_currency, language, time_zone, status, created_at, updated_at)
    SELECT id, name, email, 'USD', 'es', 'UTC', 'ACTIVE', 'now', 'now' FROM "user"`,
  `INSERT INTO groups (id, name, default_currency, status, created_by, created_at, updated_at)
    VALUES ('group', 'Group', 'USD', 'ACTIVE', 'recipient', 'now', 'now')`,
  `INSERT INTO settlements (id, group_id, from_user, to_user, amount, currency, note, status, version, created_at, confirmed_at)
    VALUES ('pending', 'group', 'payer', 'recipient', '12.30', 'USD', 'Hotel', 'PENDING', 1, 'created', NULL),
      ('confirmed', 'group', 'payer', 'recipient', '9.50', 'USD', NULL, 'CONFIRMED', 2, 'created', 'confirmed')`,
  `INSERT INTO settlement_mutations (id, actor_id, idempotency_key, fingerprint, settlement_id)
    VALUES ('created-pending', 'payer', 'key-1', 'creation-1', 'pending'),
      ('created-confirmed', 'payer', 'key-2', 'creation-2', 'confirmed'),
      ('confirmed-payment', 'recipient', 'key-3', 'confirmation', 'confirmed')`,
];
