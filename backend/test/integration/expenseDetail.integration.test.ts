import { describe, it, expect } from 'vitest';
import { SELF } from 'cloudflare:test';
import { API, Person, createGroupAs, errorCode, signIn } from './groupScenario';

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
