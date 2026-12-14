import { describe, it, expect } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import {
  API,
  Person,
  createGroupAs,
  errorCode,
  joinAsMember,
  patchRole,
  signIn,
} from './groupScenario';

/** Ningún gasto ni pago se escribe sin sesión y permiso (criterio de salida de la Fase 1). */
function send(
  method: string,
  path: string,
  person: Person | null,
  body?: object,
): Promise<Response> {
  return SELF.fetch(`${API}${path}`, {
    method,
    headers: {
      ...(person ? { cookie: person.cookie } : {}),
      'content-type': 'application/json',
      'idempotency-key': crypto.randomUUID(),
      'if-match': '1',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

function expenseBody(payer: Person, other: Person): object {
  return {
    title: 'Cena',
    paidBy: payer.userId,
    amount: '100',
    currency: 'COP',
    expenseDate: '2026-11-18T00:00:00Z',
    split: { type: 'EQUAL', participants: [{ userId: payer.userId }, { userId: other.userId }] },
  };
}

async function scenario(tag: string): Promise<{
  owner: Person;
  member: Person;
  reader: Person;
  outsider: Person;
  group: string;
  expenses: string;
  expense: string;
  writes: [string, string, object?][];
}> {
  const owner = await signIn(`owner.${tag}@example.com`, 'Ana');
  const member = await signIn(`member.${tag}@example.com`, 'Juan');
  const reader = await signIn(`reader.${tag}@example.com`, 'Eva');
  const outsider = await signIn(`outsider.${tag}@example.com`, 'Leo');
  const group = await createGroupAs(owner, 'Casa');
  await joinAsMember(owner, member, group);
  await joinAsMember(owner, reader, group);
  expect((await patchRole(owner, group, reader.userId, 'READ_ONLY')).status).toBe(200);
  const expenses = `/groups/${group}/expenses`;
  const created = await send('POST', expenses, owner, expenseBody(owner, member));
  const expense = `${expenses}/${(await created.json<{ data: { id: string } }>()).data.id}`;
  const settlements = `/groups/${group}/settlements`;
  const paid = await send('POST', settlements, member, {
    fromUser: member.userId,
    toUser: owner.userId,
    amount: '10',
  });
  const payment = `${settlements}/${(await paid.json<{ data: { id: string } }>()).data.id}`;
  const writes: [string, string, object?][] = [
    ['POST', expenses, expenseBody(owner, member)],
    ['PATCH', expense, expenseBody(owner, member)],
    ['DELETE', expense],
    ['POST', `${expense}/restore`],
    ['POST', settlements, { fromUser: member.userId, toUser: owner.userId, amount: '1' }],
    ['POST', `${payment}/confirm`],
    ['POST', `${payment}/cancel`],
    ['POST', `${payment}/reject`],
    ['POST', `${payment}/void`],
  ];
  return { owner, member, reader, outsider, group, expenses, expense, writes };
}

async function snapshot(): Promise<unknown> {
  const tables = ['expenses', 'settlements', 'audit_logs'].map((table) =>
    env.DB.prepare(`SELECT * FROM ${table} ORDER BY id`),
  );
  return (await env.DB.batch(tables)).map(({ results }) => results);
}

describe('Autorización y auditoría de gastos y pagos (Worker + D1 + Better Auth)', () => {
  it('shouldRejectEveryWriteWithoutSessionMembershipOrWritingRoleAndStoreNothing', async () => {
    const s = await scenario('permisos');
    const before = await snapshot();

    for (const [method, path, body] of s.writes) {
      for (const [person, status] of [
        [null, 401],
        [s.outsider, 404],
        [s.reader, 403],
      ] as const) {
        const response = await send(method, path, person, body);
        expect([method, path, response.status]).toEqual([method, path, status]);
      }
    }

    expect(await snapshot()).toEqual(before);
  });

  it('shouldRejectEveryWriteInAnArchivedGroup', async () => {
    const owner = await signIn('owner.archivado@example.com', 'Ana');
    const group = await createGroupAs(owner, 'Casa');
    expect((await send('POST', `/groups/${group}/archive`, owner)).status).toBe(200);

    const response = await send(
      'POST',
      `/groups/${group}/expenses`,
      owner,
      expenseBody(owner, owner),
    );

    expect([response.status, await errorCode(response)]).toEqual([409, 'GROUP_ARCHIVED']);
  });

  it('shouldNotDuplicateTheAuditOfARetriedExpenseAndStoreNothingIfTheAuditFails', async () => {
    const s = await scenario('atomica');
    const create = (key: string): Promise<Response> =>
      SELF.fetch(`${API}${s.expenses}`, {
        method: 'POST',
        headers: {
          cookie: s.owner.cookie,
          'content-type': 'application/json',
          'idempotency-key': key,
        },
        body: JSON.stringify(expenseBody(s.owner, s.member)),
      });
    const count = async (table: string): Promise<number> =>
      (await env.DB.prepare(`SELECT COUNT(*) AS total FROM ${table}`).first<number>('total')) ?? 0;
    const key = crypto.randomUUID();
    const before = await count('audit_logs');

    await create(key);
    await create(key);
    expect((await count('audit_logs')) - before).toBe(1);

    const expenses = await count('expenses');
    await env.DB.exec(
      "CREATE TRIGGER fail_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT, 'sin auditoría'); END",
    );
    try {
      expect((await create(crypto.randomUUID())).status).toBe(500);
      expect(await count('expenses')).toBe(expenses);
    } finally {
      await env.DB.exec('DROP TRIGGER fail_audit');
    }
  });

  it('shouldAuditEveryExpenseMutationWithItsAuthor', async () => {
    const s = await scenario('auditoria');
    for (const [method, path, body] of [
      ['PATCH', s.expense, expenseBody(s.owner, s.member)],
    ] as const) {
      expect((await send(method, path, s.owner, body)).status).toBe(200);
    }
    const remove = await SELF.fetch(`${API}${s.expense}`, {
      method: 'DELETE',
      headers: { cookie: s.owner.cookie, 'if-match': '2' },
    });
    const restore = await SELF.fetch(`${API}${s.expense}/restore`, {
      method: 'POST',
      headers: { cookie: s.owner.cookie, 'if-match': '3' },
    });
    expect([remove.status, restore.status]).toEqual([200, 200]);

    const expenseId = s.expense.split('/').at(-1) as string;
    const { results } = await env.DB.prepare(
      `SELECT operation, actor_id AS actor, json_extract(previous_values, '$.resourceVersion') AS before,
         json_extract(new_values, '$.resourceVersion') AS after,
         json_extract(new_values, '$.status') AS status,
         json_array_length(new_values, '$.splits') AS splits
       FROM audit_logs WHERE entity = 'Expense' AND entity_id = ? ORDER BY after`,
    )
      .bind(expenseId)
      .all();
    const actor = s.owner.userId;
    expect(results).toEqual([
      { operation: 'ExpenseCreated', actor, before: null, after: 1, status: 'ACTIVE', splits: 2 },
      { operation: 'ExpenseUpdated', actor, before: 1, after: 2, status: 'ACTIVE', splits: 2 },
      { operation: 'ExpenseDeleted', actor, before: 2, after: 3, status: 'DELETED', splits: 2 },
      { operation: 'ExpenseRestored', actor, before: 3, after: 4, status: 'ACTIVE', splits: 2 },
    ]);
    const generic = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM audit_logs WHERE instr(entity, ?) > 0',
    )
      .bind(s.expenses)
      .first<{ total: number }>();
    expect(generic?.total).toBe(0);
  });
});
