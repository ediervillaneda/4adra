import { describe, it, expect } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import { API, Person, createGroupAs, errorCode, signIn } from './groupScenario';

interface ExpenseBody {
  data: { id: string; categoryId: string | null };
}

function send(
  person: Person,
  path: string,
  method: string,
  extra: Record<string, unknown>,
  version?: number,
): Promise<Response> {
  return SELF.fetch(`${API}${path}`, {
    method,
    headers: {
      cookie: person.cookie,
      'content-type': 'application/json',
      'idempotency-key': crypto.randomUUID(),
      ...(version === undefined ? {} : { 'if-match': String(version) }),
    },
    body: JSON.stringify({
      title: 'Mercado',
      paidBy: person.userId,
      amount: '100',
      currency: 'COP',
      expenseDate: '2026-11-17T00:00:00Z',
      split: { type: 'EQUAL', participants: [{ userId: person.userId }] },
      ...extra,
    }),
  });
}

describe('Categorías de gasto (Worker + D1 + Better Auth)', () => {
  it('shouldListTheCatalogAndKeepTheCategoryThroughCreateEditAndHistory', async () => {
    const ana = await signIn('ana.categorias@example.com', 'Ana');
    const casa = await createGroupAs(ana, 'Casa');
    const expenses = `/groups/${casa}/expenses`;

    const catalog = await SELF.fetch(`${API}/categories`, { headers: { cookie: ana.cookie } });
    const list: { data: { id: string }[] } = await catalog.json();
    expect(list.data).toHaveLength(17);

    const created = await send(ana, expenses, 'POST', { categoryId: 'groceries' });
    expect(created.status).toBe(201);
    const { data }: ExpenseBody = await created.json();
    expect(data.categoryId).toBe('groceries');

    const edited = await send(ana, `${expenses}/${data.id}`, 'PATCH', { categoryId: null }, 1);
    expect((await edited.json<ExpenseBody>()).data.categoryId).toBeNull();
    const history = await env.DB.prepare(
      'SELECT previous_expense FROM expense_revisions WHERE expense_id = ?',
    )
      .bind(data.id)
      .first<{ previous_expense: string }>();
    expect(JSON.parse(history!.previous_expense)).toMatchObject({ category_id: 'groceries' });
  });

  it('shouldRejectACategoryOutsideTheCatalog', async () => {
    const ana = await signIn('ana.categoria-mala@example.com', 'Ana');
    const casa = await createGroupAs(ana, 'Casa');

    const response = await send(ana, `/groups/${casa}/expenses`, 'POST', { categoryId: 'yates' });

    expect([response.status, await errorCode(response)]).toEqual([400, 'VALIDATION_ERROR']);
  });
});
