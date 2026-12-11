import { describe, it, expect } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import {
  API,
  createGroupAs,
  errorCode,
  joinAsMember,
  patchRole,
  signIn,
  Person,
} from './groupScenario';

function getBalances(person: Person, groupId: string): Promise<Response> {
  return SELF.fetch(`${API}/groups/${groupId}/balances`, { headers: { cookie: person.cookie } });
}

describe('Balances (Worker + D1 + Better Auth)', () => {
  it('shouldReturnPaidConsumedAndBalanceFromStoredExpenses', async () => {
    const ana = await signIn('ana.balance@example.com', 'Ana');
    const juan = await signIn('juan.balance@example.com', 'Juan');
    const casa = await createGroupAs(ana, 'Casa');
    await joinAsMember(ana, juan, casa);
    const created = await SELF.fetch(`${API}/groups/${casa}/expenses`, {
      method: 'POST',
      headers: {
        cookie: ana.cookie,
        'content-type': 'application/json',
        'idempotency-key': crypto.randomUUID(),
      },
      body: JSON.stringify({
        title: 'Mercado',
        paidBy: ana.userId,
        amount: '90000',
        currency: 'COP',
        expenseDate: '2026-11-17T00:00:00Z',
        split: { type: 'EQUAL', participants: [{ userId: ana.userId }, { userId: juan.userId }] },
      }),
    });
    expect(created.status).toBe(201);

    const response = await getBalances(juan, casa);

    expect(response.status).toBe(200);
    const body: { data: { currency: string; members: { userId: string }[] } } =
      await response.json();
    expect(body.data.currency).toBe('COP');
    expect(body.data.members).toHaveLength(2);
    expect(body.data.members).toEqual(
      expect.arrayContaining([
        {
          userId: ana.userId,
          paid: '90000',
          consumed: '45000',
          sent: '0',
          received: '0',
          balance: '45000',
        },
        {
          userId: juan.userId,
          paid: '0',
          consumed: '45000',
          sent: '0',
          received: '0',
          balance: '-45000',
        },
      ]),
    );
  });

  it('shouldSuggestTransfersFromExpensesForAReadOnlyMemberOfAnArchivedGroup', async () => {
    const ana = await signIn('ana.suggestions@example.com', 'Ana');
    const juan = await signIn('juan.suggestions@example.com', 'Juan');
    const casa = await createGroupAs(ana, 'Casa');
    await joinAsMember(ana, juan, casa);
    const url = `${API}/groups/${casa}`;
    const headers = { cookie: ana.cookie, 'content-type': 'application/json' };
    const created = await SELF.fetch(`${url}/expenses`, {
      method: 'POST',
      headers: { ...headers, 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({
        title: 'Mercado',
        paidBy: ana.userId,
        amount: '100000',
        currency: 'COP',
        expenseDate: '2026-11-17T00:00:00Z',
        split: { type: 'EQUAL', participants: [{ userId: ana.userId }, { userId: juan.userId }] },
      }),
    });
    expect(created.status).toBe(201);
    expect((await patchRole(ana, casa, juan.userId, 'READ_ONLY')).status).toBe(200);
    const archived = await env.DB.prepare(
      "UPDATE groups SET status = 'ARCHIVED', version = version + 1 WHERE id = ?",
    )
      .bind(casa)
      .run();
    expect(archived.meta.changes).toBe(1);

    const response = await SELF.fetch(`${url}/settlement-suggestions`, {
      headers: { cookie: juan.cookie },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      data: {
        groupId: casa,
        currency: 'COP',
        suggestions: [{ fromUser: juan.userId, toUser: ana.userId, amount: '50000' }],
      },
    });
  });

  it('shouldHideSettlementSuggestionsFromAnOutsider', async () => {
    const ana = await signIn('ana.private.suggestions@example.com', 'Ana');
    const eva = await signIn('eva.private.suggestions@example.com', 'Eva');
    const casa = await createGroupAs(ana, 'Casa');
    const response = await SELF.fetch(`${API}/groups/${casa}/settlement-suggestions`, {
      headers: { cookie: eva.cookie },
    });
    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe('GROUP_NOT_FOUND');
  });

  it('shouldAnswer404ToAnOutsider', async () => {
    const ana = await signIn('ana.ajeno@example.com', 'Ana');
    const eva = await signIn('eva.ajeno@example.com', 'Eva');
    const casa = await createGroupAs(ana, 'Casa');

    const response = await getBalances(eva, casa);

    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe('GROUP_NOT_FOUND');
  });
});
