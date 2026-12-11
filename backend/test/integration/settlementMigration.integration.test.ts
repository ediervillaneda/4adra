import { applyD1Migrations, env } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { LEGACY_SETTLEMENT_ROWS } from '../support/legacySettlementRows';

it('shouldPreservePendingAndConfirmedPaymentsAndTheirMutationsWhenMigrating', async () => {
  const database = env.SETTLEMENT_MIGRATION_DB;
  const legacy = env.TEST_MIGRATIONS.filter(({ name }) => name < '0011_');
  await applyD1Migrations(database, legacy);
  await database.batch(LEGACY_SETTLEMENT_ROWS.map((sql) => database.prepare(sql)));
  const payments = (): Promise<D1Result> =>
    database.prepare('SELECT *, typeof(amount) AS amount_type FROM settlements ORDER BY id').all();
  const mutations = (): Promise<D1Result> =>
    database.prepare('SELECT * FROM settlement_mutations ORDER BY id').all();
  const beforePayments = (await payments()).results;
  const beforeMutations = (await mutations()).results;
  expect(beforePayments).toMatchObject([
    { status: 'CONFIRMED', amount: '9.50', amount_type: 'text' },
    { status: 'PENDING', amount: '12.30', amount_type: 'text' },
  ]);
  expect(beforeMutations).toHaveLength(3);

  await applyD1Migrations(
    database,
    env.TEST_MIGRATIONS.filter(({ name }) => name.startsWith('0011_')),
  );
  expect((await payments()).results).toEqual(beforePayments);
  expect((await mutations()).results).toEqual(beforeMutations);
  expect((await database.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  expect(
    (
      await database
        .prepare("UPDATE settlements SET status = 'CANCELLED' WHERE id = 'pending'")
        .run()
    ).meta.changes,
  ).toBe(1);
});
