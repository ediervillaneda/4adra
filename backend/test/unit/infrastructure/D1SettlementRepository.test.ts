import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { URL } from 'node:url';
import { expect, it } from 'vitest';
import { GroupId } from '../../../src/domain/group/GroupId';
import { Money } from '../../../src/domain/money/Money';
import { Settlement } from '../../../src/domain/settlement/Settlement';
import { SettlementMutation } from '../../../src/domain/settlement/SettlementRepository';
import { UserId } from '../../../src/domain/user/UserId';
import { D1SettlementRepository } from '../../../src/infrastructure/d1/D1SettlementRepository';

interface BoundStatement {
  run(): { meta: { changes: number | bigint } };
  all(): Promise<{ results: Record<string, unknown>[] }>;
  first(): Promise<Record<string, unknown> | null>;
}

// Ejecuta el SQL real y las migraciones reales, con el batch transaccional de D1 sobre SQLite.
function sqliteBinding(sqlite: DatabaseSync): D1Database {
  const prepare = (sql: string): { bind: (...args: SQLInputValue[]) => BoundStatement } => ({
    bind: (...args: SQLInputValue[]): BoundStatement => {
      const statement = sqlite.prepare(sql);
      return {
        run: () => ({ meta: { changes: statement.run(...args).changes } }),
        all: () => Promise.resolve({ results: statement.all(...args) }),
        first: () => Promise.resolve(statement.get(...args) ?? null),
      };
    },
  });
  return {
    prepare,
    batch: (statements: BoundStatement[]): Promise<ReturnType<BoundStatement['run']>[]> => {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map((statement) => statement.run());
        sqlite.exec('COMMIT');
        return Promise.resolve(results);
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as D1Database;
}

it('shouldGuardSettlementWritesAgainstChangedExpensesAndConfirmedPaymentsInSql', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const migrations = new URL('../../../migrations/', import.meta.url);
  for (const file of readdirSync(migrations).sort()) {
    sqlite.exec(readFileSync(new URL(file, migrations), 'utf8'));
  }
  sqlite.exec(`
    INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES
      ('from', 'From', 'from@example.com', 1, 'now', 'now'), ('to', 'To', 'to@example.com', 1, 'now', 'now');
    INSERT INTO users (id, display_name, email, preferred_currency, language, time_zone, status, created_at, updated_at)
      SELECT id, name, email, 'COP', 'es', 'UTC', 'ACTIVE', 'now', 'now' FROM "user";
    INSERT INTO groups (id, name, default_currency, status, created_by, created_at, updated_at)
      VALUES ('group', 'Group', 'COP', 'ACTIVE', 'to', 'now', 'now');
    INSERT INTO group_members (group_id, user_id, role, status, joined_at, updated_at) VALUES
      ('group', 'from', 'MEMBER', 'ACTIVE', 'now', 'now'), ('group', 'to', 'OWNER', 'ACTIVE', 'now', 'now');
    INSERT INTO expenses (id, group_id, title, paid_by, currency, exchange_rate, original_amount,
        converted_amount, split_type, calculation_profile_id, calculation_profile_version, expense_date,
        status, version, created_by, created_at, updated_at, idempotency_key, request_fingerprint)
      VALUES ('expense', 'group', 'Hotel', 'to', 'COP', '1', '100', '100', 'EQUAL', 'default', 1,
        'now', 'ACTIVE', 1, 'to', 'now', 'now', 'key', 'fingerprint');
  `);
  const repository = new D1SettlementRepository(sqliteBinding(sqlite));
  const groupId = GroupId.fromString('group');
  const fromUser = UserId.fromString('from');
  const toUser = UserId.fromString('to');
  const pending: Settlement = {
    id: 'payment_a',
    groupId,
    fromUser,
    toUser,
    amount: Money.parse('60', 'COP'),
    note: null,
    status: 'PENDING',
    createdAt: '2026-11-12T10:00:00.000Z',
    confirmedAt: null,
    version: 1,
  };
  const base: SettlementMutation = {
    id: 'create_a',
    settlement: pending,
    actorId: fromUser,
    actorRole: 'MEMBER',
    key: 'create_a',
    fingerprint: 'create_a',
    requestId: 'req',
    debtorIsActive: true,
    expenses: [['expense', 1]],
    confirmedSettlements: [],
  };
  expect(await repository.save(base)).toBe(true);
  expect(await repository.save({ ...base, id: 'create_retry' })).toBe(false);
  expect(await repository.findMutation(fromUser, base.key)).toEqual({
    fingerprint: 'create_a',
    settlementId: pending.id,
  });
  expect(
    await repository.save({
      ...base,
      id: 'create_b',
      key: 'create_b',
      settlement: { ...pending, id: 'payment_b' },
    }),
  ).toBe(true);
  const confirmation: SettlementMutation = {
    ...base,
    id: 'confirm_a',
    key: 'confirm_a',
    actorId: toUser,
    actorRole: 'OWNER',
    settlement: {
      ...pending,
      status: 'CONFIRMED',
      version: 2,
      confirmedAt: '2026-11-12T11:00:00.000Z',
    },
  };
  sqlite.exec("UPDATE expenses SET version = 2, original_amount = '90' WHERE id = 'expense'");
  expect(await repository.save(confirmation)).toBe(false);
  sqlite.exec("UPDATE expenses SET version = 3, status = 'DELETED' WHERE id = 'expense'");
  expect(await repository.save({ ...confirmation, expenses: [['expense', 2]] })).toBe(false);
  expect(await repository.findMutation(toUser, confirmation.key)).toBeNull();
  expect((await repository.list(groupId)).map(({ id, status }) => [id, status])).toEqual([
    ['payment_a', 'PENDING'],
    ['payment_b', 'PENDING'],
  ]);
  sqlite.exec("UPDATE expenses SET version = 4, status = 'ACTIVE' WHERE id = 'expense'");
  expect(await repository.save({ ...confirmation, expenses: [['expense', 4]] })).toBe(true);
  expect(
    await repository.save({
      ...confirmation,
      id: 'confirm_b',
      key: 'confirm_b',
      expenses: [['expense', 4]],
      settlement: { ...confirmation.settlement, id: 'payment_b' },
    }),
  ).toBe(false);
  expect((await repository.list(groupId)).map(({ status }) => status)).toEqual([
    'CONFIRMED',
    'PENDING',
  ]);
  expect(
    sqlite
      .prepare('SELECT operation FROM audit_logs ORDER BY rowid')
      .all()
      .map(({ operation }) => operation),
  ).toEqual(['SettlementCreated', 'SettlementCreated', 'SettlementConfirmed']);
  const audit = sqlite
    .prepare(
      "SELECT previous_values, new_values FROM audit_logs WHERE operation = 'SettlementConfirmed'",
    )
    .get();
  expect(audit?.previous_values).toEqual(expect.stringContaining('"status":"PENDING"'));
  expect(audit?.new_values).toEqual(expect.stringContaining('"status":"CONFIRMED"'));
  sqlite.close();
});
