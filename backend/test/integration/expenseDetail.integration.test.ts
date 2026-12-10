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

async function createExpense(person: Person, groupId: string): Promise<string> {
  const response = await SELF.fetch(`${API}/groups/${groupId}/expenses`, {
    method: 'POST',
    headers: {
      cookie: person.cookie,
      'content-type': 'application/json',
      'idempotency-key': crypto.randomUUID(),
    },
    body: JSON.stringify({
      title: 'Mercado',
      paidBy: person.userId,
      amount: '90000',
      currency: 'COP',
      expenseDate: '2026-11-17T00:00:00Z',
      split: { type: 'EQUAL', participants: [{ userId: person.userId }] },
    }),
  });
  const body: { data: { id: string } } = await response.json();
  return body.data.id;
}

function getExpense(person: Person, groupId: string, expenseId: string): Promise<Response> {
  return SELF.fetch(`${API}/groups/${groupId}/expenses/${expenseId}`, {
    headers: { cookie: person.cookie },
  });
}

describe('Detalle de un gasto (Worker + D1 + Better Auth)', () => {
  it('shouldPersistOnlyTheWinningConcurrentEditAndItsRevision', async () => {
    const ana = await signIn('ana.edicion@example.com', 'Ana');
    const casa = await createGroupAs(ana, 'Casa');
    const expenseId = await createExpense(ana, casa);
    const edit = (amount: string, key: string): Promise<Response> =>
      SELF.fetch(`${API}/groups/${casa}/expenses/${expenseId}`, {
        method: 'PATCH',
        headers: {
          cookie: ana.cookie,
          'content-type': 'application/json',
          'if-match': '1',
          'idempotency-key': key,
        },
        body: JSON.stringify({
          title: 'Mercado corregido',
          paidBy: ana.userId,
          amount,
          currency: 'COP',
          expenseDate: '2026-11-18T00:00:00Z',
          split: { type: 'SHARES', participants: [{ userId: ana.userId, shares: 2 }] },
        }),
      });
    const amounts = ['10', '20'];
    const keys = amounts.map(() => crypto.randomUUID());
    const responses = await Promise.all(amounts.map((amount, index) => edit(amount, keys[index]!)));
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const winner = responses.findIndex(({ status }) => status === 200);
    expect(await errorCode(responses[1 - winner]!)).toBe('STALE_VERSION');
    const expected = {
      id: expenseId,
      title: 'Mercado corregido',
      resourceVersion: 2,
      split: { type: 'SHARES', participants: [{ amount: amounts[winner], shares: 2 }] },
    };
    expect(await (await getExpense(ana, casa, expenseId)).json()).toMatchObject({ data: expected });
    expect(await (await edit(amounts[winner]!, keys[winner]!)).json()).toMatchObject({
      data: expected,
    });
    const list = await SELF.fetch(`${API}/groups/${casa}/expenses`, {
      headers: { cookie: ana.cookie },
    });
    expect(await list.json()).toMatchObject({ data: [expected] });
    const balances = await SELF.fetch(`${API}/groups/${casa}/balances`, {
      headers: { cookie: ana.cookie },
    });
    expect(await balances.json()).toMatchObject({
      data: {
        members: [
          { userId: ana.userId, paid: amounts[winner], consumed: amounts[winner], balance: '0' },
        ],
      },
    });

    const history = await env.DB.prepare('SELECT * FROM expense_revisions WHERE expense_id = ?')
      .bind(expenseId)
      .all<{
        actor_id: string;
        replaced_version: number;
        idempotency_key: string;
        previous_expense: string;
        previous_splits: string;
      }>();
    expect(history.results).toHaveLength(1);
    const previous = history.results[0]!;
    expect(previous).toMatchObject({
      actor_id: ana.userId,
      replaced_version: 1,
      idempotency_key: keys[winner],
    });
    expect(JSON.parse(previous.previous_expense)).toMatchObject({
      title: 'Mercado',
      original_amount: '90000',
      version: 1,
    });
    expect(JSON.parse(previous.previous_splits)).toEqual([
      { user_id: ana.userId, amount: '90000', percentage: null, shares: null },
    ]);
    await expect(
      env.DB.prepare('UPDATE expense_revisions SET replaced_version = 3 WHERE expense_id = ?')
        .bind(expenseId)
        .run(),
    ).rejects.toThrow(/inmutable/);
    await expect(
      env.DB.prepare('DELETE FROM expense_revisions WHERE expense_id = ?').bind(expenseId).run(),
    ).rejects.toThrow(/inmutable/);
  });

  it('shouldDenyReadOnlyMembersAndRejectEditsInArchivedGroups', async () => {
    const ana = await signIn('ana.archiva-edicion@example.com', 'Ana');
    const juan = await signIn('juan.solo-lectura-edicion@example.com', 'Juan');
    const casa = await createGroupAs(ana, 'Casa');
    await joinAsMember(ana, juan, casa);
    expect((await patchRole(ana, casa, juan.userId, 'READ_ONLY')).status).toBe(200);
    const expenseId = await createExpense(ana, casa);
    const editAs = (actor: Person): Promise<Response> =>
      SELF.fetch(`${API}/groups/${casa}/expenses/${expenseId}`, {
        method: 'PATCH',
        headers: {
          cookie: actor.cookie,
          'content-type': 'application/json',
          'if-match': '1',
          'idempotency-key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          title: 'Mercado corregido',
          paidBy: ana.userId,
          amount: '100',
          currency: 'COP',
          expenseDate: '2026-11-18T00:00:00Z',
          split: { type: 'EQUAL', participants: [{ userId: ana.userId }] },
        }),
      });
    const readOnly = await editAs(juan);
    expect(readOnly.status).toBe(403);
    expect(await errorCode(readOnly)).toBe('PERMISSION_DENIED');

    const archived = await SELF.fetch(`${API}/groups/${casa}/archive`, {
      method: 'POST',
      headers: { cookie: ana.cookie },
    });
    expect(archived.status).toBe(200);
    const rejected = await editAs(ana);
    expect(rejected.status).toBe(409);
    expect(await errorCode(rejected)).toBe('GROUP_ARCHIVED');
    expect(await (await getExpense(ana, casa, expenseId)).json()).toMatchObject({
      data: { resourceVersion: 1, title: 'Mercado', originalAmount: '90000' },
    });
  });

  it('shouldReturnTheStoredExpenseWithItsShares', async () => {
    const ana = await signIn('ana.detalle@example.com', 'Ana');
    const casa = await createGroupAs(ana, 'Casa');
    const expenseId = await createExpense(ana, casa);

    const response = await getExpense(ana, casa, expenseId);

    expect(response.status).toBe(200);
    const body: { data: Record<string, unknown> } = await response.json();
    expect(body.data).toMatchObject({
      id: expenseId,
      title: 'Mercado',
      split: { participants: [{ userId: ana.userId, amount: '90000' }] },
    });
  });

  it('shouldNotShowAnExpenseThroughAnotherGroup', async () => {
    const ana = await signIn('ana.cruce@example.com', 'Ana');
    const casa = await createGroupAs(ana, 'Casa');
    const playa = await createGroupAs(ana, 'Playa');
    const expenseId = await createExpense(ana, casa);

    const response = await getExpense(ana, playa, expenseId);

    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe('EXPENSE_NOT_FOUND');
  });
});
