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
  it('shouldSoftDeleteOnlyOnceAndExcludeTheExpenseFromReads', async () => {
    const owner = await signIn('owner.borrado@example.com', 'Ana');
    const member = await signIn('member.borrado@example.com', 'Juan');
    const group = await createGroupAs(owner, 'Casa');
    const otherGroup = await createGroupAs(owner, 'Playa');
    const expenseId = await createExpense(owner, group);
    const url = `${API}/groups/${group}/expenses/${expenseId}`;
    const remove = (actor: Person, version = '1', path = url): Promise<Response> =>
      SELF.fetch(path, {
        method: 'DELETE',
        headers: { cookie: actor.cookie, 'if-match': version },
      });
    const expectError = async (response: Response, status: number, code: string): Promise<void> => {
      expect(response.status).toBe(status);
      expect(await errorCode(response)).toBe(code);
    };
    await expectError(await remove(member), 404, 'GROUP_NOT_FOUND');
    await joinAsMember(owner, member, group);
    await expectError(
      await remove(owner, '1', url.replace(group, otherGroup)),
      404,
      'EXPENSE_NOT_FOUND',
    );
    await expectError(await remove(member, '2'), 409, 'STALE_VERSION');

    const stored = (): Promise<{ status: string; version: number; updated_at: string } | null> =>
      env.DB.prepare('SELECT status, version, updated_at FROM expenses WHERE id = ?')
        .bind(expenseId)
        .first<{ status: string; version: number; updated_at: string }>();
    await env.DB.prepare('UPDATE expenses SET updated_at = ? WHERE id = ?')
      .bind('2000-01-01T00:00:00.000Z', expenseId)
      .run();
    const before = await stored();
    const responses = await Promise.all([remove(member), remove(owner)]);
    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
    const deleted = await stored();
    expect(deleted).toMatchObject({ status: 'DELETED', version: 2 });
    expect(deleted?.['updated_at']).not.toBe(before?.['updated_at']);
    expect((await remove(member)).status).toBe(200);
    expect(await stored()).toEqual(deleted);
    await expectError(await getExpense(owner, group, expenseId), 404, 'EXPENSE_NOT_FOUND');
    const headers = { cookie: owner.cookie };
    expect(
      await (await SELF.fetch(`${API}/groups/${group}/expenses`, { headers })).json(),
    ).toMatchObject({ data: [] });
    const balances: { data: { members: unknown[] } } = await (
      await SELF.fetch(`${API}/groups/${group}/balances`, { headers })
    ).json();
    expect(balances.data.members).toContainEqual({
      userId: owner.userId,
      paid: '0',
      consumed: '0',
      balance: '0',
      sent: '0',
      received: '0',
    });

    expect((await patchRole(owner, group, member.userId, 'READ_ONLY')).status).toBe(200);
    await expectError(await remove(member), 403, 'PERMISSION_DENIED');
    expect(
      (await SELF.fetch(`${API}/groups/${group}/archive`, { method: 'POST', headers })).status,
    ).toBe(200);
    await expectError(await remove(owner), 409, 'GROUP_ARCHIVED');
    expect(await stored()).toEqual(deleted);
  });

  it('shouldRestoreOnlyOnceWithTheOriginalSplitAfterThePayerLeaves', async () => {
    const owner = await signIn('owner.restore@example.com', 'Ana');
    const payer = await signIn('payer.restore@example.com', 'Juan');
    const reader = await signIn('reader.restore@example.com', 'Eva');
    const group = await createGroupAs(owner, 'Casa');
    await joinAsMember(owner, payer, group);
    await joinAsMember(owner, reader, group);
    await patchRole(owner, group, reader.userId, 'READ_ONLY');
    const id = await createExpense(payer, group);
    const list = `${API}/groups/${group}/expenses`;
    const path = `${list}/${id}`;
    const request = (
      actor: Person,
      url: string,
      method = 'GET',
      version = '2',
    ): Promise<Response> =>
      SELF.fetch(url, { method, headers: { cookie: actor.cookie, 'if-match': version } });
    const restore = (actor: Person, version = '2'): Promise<Response> =>
      request(actor, `${path}/restore`, 'POST', version);
    const before: { data: { split: unknown } } = await (await request(owner, path)).json();
    const balancePath = `${API}/groups/${group}/balances`;
    expect((await request(owner, path, 'DELETE', '1')).status).toBe(200);
    expect((await request(payer, `${API}/groups/${group}/leave`, 'POST')).status).toBe(200);
    const activeId = await createExpense(owner, group);
    const otherDeletedId = await createExpense(owner, group);
    expect((await request(owner, `${list}/${otherDeletedId}`, 'DELETE', '1')).status).toBe(200);

    const deleted = await request(owner, `${list}?status=DELETED`);
    expect(deleted.status).toBe(200);
    const body: { data: { id: string; status: string; resourceVersion: number }[] } =
      await deleted.json();
    expect(body.data.map((expense) => expense.id)).toEqual([id, otherDeletedId].sort().reverse());
    expect(body.data).toContainEqual(
      expect.objectContaining({ id, status: 'DELETED', resourceVersion: 2 }),
    );
    expect(await (await request(reader, `${list}?status=ACTIVE`)).json()).toMatchObject({
      data: [{ id: activeId, status: 'ACTIVE' }],
    });
    for (const response of [
      await request(reader, `${list}?status=DELETED`),
      await restore(reader),
    ]) {
      expect([response.status, await errorCode(response)]).toEqual([403, 'PERMISSION_DENIED']);
    }
    await env.DB.prepare("UPDATE expenses SET updated_at = '2000-01-01T00:00:00.000Z' WHERE id = ?")
      .bind(id)
      .run();
    const attempts = await Promise.all([restore(owner), restore(owner)]);
    expect(attempts.map(({ status }) => status)).toEqual([200, 200]);
    const restored: { data: { updatedAt: string } } = await (await request(owner, path)).json();
    expect(restored.data).toMatchObject({
      status: 'ACTIVE',
      resourceVersion: 3,
      paidBy: payer.userId,
      split: before.data.split,
    });
    expect(restored.data.updatedAt).not.toBe('2000-01-01T00:00:00.000Z');
    expect((await restore(owner)).status).toBe(200);
    expect(await (await request(owner, path)).json()).toMatchObject({ data: restored.data });
    const deniedReplay = await restore(reader);
    expect([deniedReplay.status, await errorCode(deniedReplay)]).toEqual([
      403,
      'PERMISSION_DENIED',
    ]);
    const balances: { data: { members: unknown[] } } = await (
      await request(owner, balancePath)
    ).json();
    expect(balances.data.members).toContainEqual({
      userId: payer.userId,
      paid: '90000',
      consumed: '90000',
      balance: '0',
      sent: '0',
      received: '0',
    });
    expect((await request(owner, path, 'DELETE', '3')).status).toBe(200);
    const stale = await restore(owner);
    expect([stale.status, await errorCode(stale)]).toEqual([409, 'STALE_VERSION']);
    expect((await request(owner, path)).status).toBe(404);
  });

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
