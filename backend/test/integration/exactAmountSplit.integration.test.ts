import { describe, it, expect } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import { API, Person, createGroupAs, errorCode, joinAsMember, signIn } from './groupScenario';

function postExact(
  person: Person,
  groupId: string,
  amounts: [Person, string][],
  idempotencyKey: string = crypto.randomUUID(),
): Promise<Response> {
  return SELF.fetch(`${API}/groups/${groupId}/expenses`, {
    method: 'POST',
    headers: {
      cookie: person.cookie,
      'content-type': 'application/json',
      'idempotency-key': idempotencyKey,
    },
    body: JSON.stringify({
      title: 'Cena',
      paidBy: person.userId,
      amount: '90000',
      currency: 'COP',
      expenseDate: '2026-11-17T00:00:00Z',
      split: {
        type: 'EXACT_AMOUNT',
        participants: amounts.map(([{ userId }, amount]) => ({ userId, amount })),
      },
    }),
  });
}

describe('Reparto por montos exactos (Worker + D1 + Better Auth)', () => {
  it('shouldStoreTheExactAmountsAndRejectARetryWithOtherAmounts', async () => {
    const ana = await signIn('ana.exacto@example.com', 'Ana');
    const juan = await signIn('juan.exacto@example.com', 'Juan');
    const casa = await createGroupAs(ana, 'Casa');
    await joinAsMember(ana, juan, casa);
    const key = crypto.randomUUID();

    const created = await postExact(
      ana,
      casa,
      [
        [ana, '60000'],
        [juan, '30000'],
      ],
      key,
    );

    expect(created.status).toBe(201);
    const body: { data: { id: string; split: { type: string } } } = await created.json();
    expect(body.data.split.type).toBe('EXACT_AMOUNT');
    const detail: { data: { split: { type: string; participants: unknown[] } } } = await (
      await SELF.fetch(`${API}/groups/${casa}/expenses/${body.data.id}`, {
        headers: { cookie: juan.cookie },
      })
    ).json();
    expect(detail.data.split.type).toBe('EXACT_AMOUNT');
    expect(detail.data.split.participants).toEqual(
      expect.arrayContaining([
        { userId: ana.userId, amount: '60000' },
        { userId: juan.userId, amount: '30000' },
      ]),
    );
    const stored = await env.DB.prepare('SELECT split_type FROM expenses WHERE id = ?')
      .bind(body.data.id)
      .first();
    expect(stored).toEqual({ split_type: 'EXACT_AMOUNT' });

    const retried = await postExact(
      ana,
      casa,
      [
        [ana, '30000'],
        [juan, '60000'],
      ],
      key,
    );
    expect(retried.status).toBe(409);
    expect(await errorCode(retried)).toBe('IDEMPOTENCY_CONFLICT');
  });
});
