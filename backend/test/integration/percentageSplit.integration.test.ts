import { describe, it, expect } from 'vitest';
import { SELF } from 'cloudflare:test';
import { API, createGroupAs, joinAsMember, signIn } from './groupScenario';

describe('Reparto por porcentajes (Worker + D1 + Better Auth)', () => {
  it('shouldStoreAndReturnEachPercentageWithItsShare', async () => {
    const ana = await signIn('ana.porciento@example.com', 'Ana');
    const juan = await signIn('juan.porciento@example.com', 'Juan');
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
        title: 'Hotel',
        paidBy: ana.userId,
        amount: '90000',
        currency: 'COP',
        expenseDate: '2026-11-17T00:00:00Z',
        split: {
          type: 'PERCENTAGE',
          participants: [
            { userId: ana.userId, percentage: '60' },
            { userId: juan.userId, percentage: '40' },
          ],
        },
      }),
    });

    expect(created.status).toBe(201);
    const body: { data: { id: string } } = await created.json();
    const detail: { data: { split: { type: string; participants: unknown[] } } } = await (
      await SELF.fetch(`${API}/groups/${casa}/expenses/${body.data.id}`, {
        headers: { cookie: juan.cookie },
      })
    ).json();
    expect(detail.data.split.type).toBe('PERCENTAGE');
    expect(detail.data.split.participants).toEqual(
      expect.arrayContaining([
        { userId: ana.userId, amount: '54000', percentage: '60' },
        { userId: juan.userId, amount: '36000', percentage: '40' },
      ]),
    );
  });
});
