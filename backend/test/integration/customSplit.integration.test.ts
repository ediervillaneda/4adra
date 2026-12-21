import { describe, it, expect } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import { API, Person, createGroupAs, errorCode, joinAsMember, signIn } from './groupScenario';

type Part = { person: Person; amount?: string; percentage?: string };

function body(payer: Person, parts: Part[], amount = '200000'): string {
  return JSON.stringify({
    title: 'Hotel',
    paidBy: payer.userId,
    amount,
    currency: 'COP',
    expenseDate: '2026-11-17T00:00:00Z',
    split: {
      type: 'CUSTOM',
      participants: parts.map(({ person, amount: fixed, percentage }) => ({
        userId: person.userId,
        ...(fixed === undefined ? {} : { amount: fixed }),
        ...(percentage === undefined ? {} : { percentage }),
      })),
    },
  });
}

function postCustom(payer: Person, groupId: string, parts: Part[]): Promise<Response> {
  return SELF.fetch(`${API}/groups/${groupId}/expenses`, {
    method: 'POST',
    headers: {
      cookie: payer.cookie,
      'content-type': 'application/json',
      'idempotency-key': crypto.randomUUID(),
    },
    body: body(payer, parts),
  });
}

async function threePeople(
  suffix: string,
): Promise<{ ana: Person; juan: Person; eva: Person; casa: string }> {
  const ana = await signIn(`ana.${suffix}@example.com`, 'Ana');
  const juan = await signIn(`juan.${suffix}@example.com`, 'Juan');
  const eva = await signIn(`eva.${suffix}@example.com`, 'Eva');
  const casa = await createGroupAs(ana, 'Casa');
  await joinAsMember(ana, juan, casa);
  await joinAsMember(ana, eva, casa);
  return { ana, juan, eva, casa };
}

describe('Reparto combinado (Worker + D1 + Better Auth)', () => {
  it('shouldCreateAndReadACustomExpenseWithFixedAndPercentageParts', async () => {
    const { ana, juan, eva, casa } = await threePeople('combinado');

    const created = await postCustom(ana, casa, [
      { person: ana, amount: '50000' },
      { person: juan, percentage: '50' },
      { person: eva, percentage: '50' },
    ]);

    expect(created.status).toBe(201);
    const { data }: { data: { id: string } } = await created.json();
    const detail: { data: { split: { type: string; participants: unknown[] } } } = await (
      await SELF.fetch(`${API}/groups/${casa}/expenses/${data.id}`, {
        headers: { cookie: juan.cookie },
      })
    ).json();
    expect(detail.data.split.type).toBe('CUSTOM');
    expect(detail.data.split.participants).toHaveLength(3);
    expect(detail.data.split.participants).toEqual(
      expect.arrayContaining([
        { userId: ana.userId, amount: '50000' },
        { userId: juan.userId, amount: '75000', percentage: '50' },
        { userId: eva.userId, amount: '75000', percentage: '50' },
      ]),
    );
    const stored = await env.DB.prepare(
      'SELECT user_id, amount, percentage FROM expense_splits WHERE expense_id = ?',
    )
      .bind(data.id)
      .all();
    expect(stored.results).toEqual(
      expect.arrayContaining([
        { user_id: ana.userId, amount: '50000', percentage: null },
        { user_id: juan.userId, amount: '75000', percentage: '50' },
      ]),
    );
    const balances: { data: { members: { userId: string; balance: string }[] } } = await (
      await SELF.fetch(`${API}/groups/${casa}/balances`, { headers: { cookie: ana.cookie } })
    ).json();
    expect(balances.data.members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: ana.userId, balance: '150000' }),
        expect.objectContaining({ userId: juan.userId, balance: '-75000' }),
        expect.objectContaining({ userId: eva.userId, balance: '-75000' }),
      ]),
    );
  });

  it('shouldRejectACustomSplitThatDoesNotCloseAndStoreNothing', async () => {
    const { ana, juan, casa } = await threePeople('noCierra');

    const aboveTotal = await postCustom(ana, casa, [
      { person: ana, amount: '250000' },
      { person: juan, percentage: '100' },
    ]);
    const notAHundred = await postCustom(ana, casa, [
      { person: ana, amount: '50000' },
      { person: juan, percentage: '60' },
    ]);

    expect([aboveTotal.status, await errorCode(aboveTotal)]).toEqual([400, 'INVALID_SPLIT']);
    expect([notAHundred.status, await errorCode(notAHundred)]).toEqual([400, 'INVALID_SPLIT']);
    const count = await env.DB.prepare('SELECT COUNT(*) AS total FROM expenses WHERE group_id = ?')
      .bind(casa)
      .first();
    expect(count).toEqual({ total: 0 });
  });

  it('shouldEditAnExpenseIntoACustomSplitAndKeepItsHistory', async () => {
    const { ana, juan, eva, casa } = await threePeople('editar');
    const first = await SELF.fetch(`${API}/groups/${casa}/expenses`, {
      method: 'POST',
      headers: {
        cookie: ana.cookie,
        'content-type': 'application/json',
        'idempotency-key': crypto.randomUUID(),
      },
      body: JSON.stringify({
        title: 'Hotel',
        paidBy: ana.userId,
        amount: '200000',
        currency: 'COP',
        expenseDate: '2026-11-17T00:00:00Z',
        split: { type: 'EQUAL', participants: [ana, juan, eva].map(({ userId }) => ({ userId })) },
      }),
    });
    const { data }: { data: { id: string } } = await first.json();

    const edited = await SELF.fetch(`${API}/groups/${casa}/expenses/${data.id}`, {
      method: 'PATCH',
      headers: {
        cookie: ana.cookie,
        'content-type': 'application/json',
        'if-match': '1',
        'idempotency-key': crypto.randomUUID(),
      },
      body: body(ana, [
        { person: ana, amount: '50000' },
        { person: juan, percentage: '50' },
        { person: eva, percentage: '50' },
      ]),
    });

    expect(edited.status).toBe(200);
    expect(await edited.json()).toMatchObject({
      data: { id: data.id, resourceVersion: 2, split: { type: 'CUSTOM' } },
    });
    const history = await env.DB.prepare(
      'SELECT replaced_version, previous_splits FROM expense_revisions WHERE expense_id = ?',
    )
      .bind(data.id)
      .all<{ replaced_version: number; previous_splits: string }>();
    expect(history.results).toHaveLength(1);
    expect(history.results[0]?.replaced_version).toBe(1);
    expect(JSON.parse(history.results[0]?.previous_splits ?? '[]')).toHaveLength(3);
  });
});
