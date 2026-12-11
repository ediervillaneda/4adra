import { describe, it, expect } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import { API, Person, createGroupAs, errorCode, signIn } from './groupScenario';

interface ExpenseBody {
  data: { id: string; title: string; expenseDate: string; expenseTime: string | null };
}

function expenseBody(person: Person, overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    title: 'Mercado',
    paidBy: person.userId,
    amount: '100',
    currency: 'COP',
    expenseDate: '2026-11-17T00:00:00Z',
    split: { type: 'EQUAL', participants: [{ userId: person.userId }] },
    ...overrides,
  });
}

function postExpense(
  person: Person,
  groupId: string,
  overrides: Record<string, unknown> = {},
  key: string = crypto.randomUUID(),
): Promise<Response> {
  return SELF.fetch(`${API}/groups/${groupId}/expenses`, {
    method: 'POST',
    headers: { cookie: person.cookie, 'content-type': 'application/json', 'idempotency-key': key },
    body: expenseBody(person, overrides),
  });
}

function patchExpense(
  person: Person,
  groupId: string,
  expenseId: string,
  version: number,
  overrides: Record<string, unknown>,
): Promise<Response> {
  return SELF.fetch(`${API}/groups/${groupId}/expenses/${expenseId}`, {
    method: 'PATCH',
    headers: {
      cookie: person.cookie,
      'content-type': 'application/json',
      'if-match': String(version),
      'idempotency-key': crypto.randomUUID(),
    },
    body: expenseBody(person, overrides),
  });
}

async function bodyOf(response: Response): Promise<ExpenseBody> {
  return response.json();
}

async function titlesInListOrder(person: Person, groupId: string): Promise<string[]> {
  const response = await SELF.fetch(`${API}/groups/${groupId}/expenses`, {
    headers: { cookie: person.cookie },
  });
  const list: { data: { title: string }[] } = await response.json();
  return list.data.map(({ title }) => title);
}

describe('Hora del gasto (Worker + D1 + Better Auth)', () => {
  it('shouldCreateAnExpenseWithTimeAndReturnItInTheResponseDetailAndList', async () => {
    const ana = await signIn('ana.hora@example.com', 'Ana');
    const casa = await createGroupAs(ana, 'Casa');

    const created = await postExpense(ana, casa, { expenseTime: '18:45' });

    expect(created.status).toBe(201);
    const body: ExpenseBody = await created.json();
    expect(body.data.expenseTime).toBe('18:45');
    const detail: ExpenseBody = await (
      await SELF.fetch(`${API}/groups/${casa}/expenses/${body.data.id}`, {
        headers: { cookie: ana.cookie },
      })
    ).json();
    expect(detail.data.expenseTime).toBe('18:45');
    const list: { data: ExpenseBody['data'][] } = await (
      await SELF.fetch(`${API}/groups/${casa}/expenses`, { headers: { cookie: ana.cookie } })
    ).json();
    expect(list.data.map(({ expenseTime }) => expenseTime)).toEqual(['18:45']);
  });

  it('shouldCreateAnExpenseWithoutTimeAsNull', async () => {
    const ana = await signIn('ana.sin-hora@example.com', 'Ana');
    const casa = await createGroupAs(ana, 'Casa');

    const created = await postExpense(ana, casa);

    expect(created.status).toBe(201);
    expect((await bodyOf(created)).data.expenseTime).toBeNull();
  });

  it('shouldRejectAnInvalidTimeWithoutCreatingAnything', async () => {
    const ana = await signIn('ana.hora-mala@example.com', 'Ana');
    const casa = await createGroupAs(ana, 'Casa');

    const response = await postExpense(ana, casa, { expenseTime: '25:00' });

    expect([response.status, await errorCode(response)]).toEqual([400, 'VALIDATION_ERROR']);
    const stored = await env.DB.prepare('SELECT COUNT(*) AS total FROM expenses WHERE group_id = ?')
      .bind(casa)
      .first<{ total: number }>();
    expect(stored?.total).toBe(0);
  });

  it('shouldChangeAndClearTheTimeWhenEditingAndKeepThePreviousOneInTheHistory', async () => {
    const ana = await signIn('ana.edita-hora@example.com', 'Ana');
    const casa = await createGroupAs(ana, 'Casa');
    const created: ExpenseBody = await (
      await postExpense(ana, casa, { expenseTime: '08:00' })
    ).json();

    const changed = await patchExpense(ana, casa, created.data.id, 1, { expenseTime: '21:30' });
    const cleared = await patchExpense(ana, casa, created.data.id, 2, {});

    expect((await bodyOf(changed)).data.expenseTime).toBe('21:30');
    expect((await bodyOf(cleared)).data.expenseTime).toBeNull();
    const history = await env.DB.prepare(
      'SELECT previous_expense FROM expense_revisions WHERE expense_id = ? ORDER BY replaced_version',
    )
      .bind(created.data.id)
      .all<{ previous_expense: string }>();
    expect(
      history.results.map(
        ({ previous_expense }) =>
          (JSON.parse(previous_expense) as { expense_time: string | null }).expense_time,
      ),
    ).toEqual(['08:00', '21:30']);
  });

  it('shouldListTheSameDayByTimeDescendingTreatingNoTimeAsMidnight', async () => {
    const ana = await signIn('ana.orden-hora@example.com', 'Ana');
    const casa = await createGroupAs(ana, 'Casa');
    for (const [title, expenseTime] of [
      ['Mañana', '08:00'],
      ['Sin hora A', null],
      ['Noche', '22:15'],
      ['Medianoche', '00:00'],
      ['Sin hora B', null],
      ['Mediodía', '12:00'],
    ]) {
      await postExpense(ana, casa, { title, expenseTime });
    }
    await postExpense(ana, casa, { title: 'Día anterior', expenseDate: '2026-11-16T00:00:00Z' });

    // Sin hora cuenta como 00:00 y empata por id descendente: el creado después va primero.
    expect(await titlesInListOrder(ana, casa)).toEqual([
      'Noche',
      'Mediodía',
      'Mañana',
      'Sin hora B',
      'Medianoche',
      'Sin hora A',
      'Día anterior',
    ]);
  });

  it('shouldReturnTheSameExpenseOnRetryWithTheSameTimeAndConflictWithAnotherTime', async () => {
    const ana = await signIn('ana.reintento-hora@example.com', 'Ana');
    const casa = await createGroupAs(ana, 'Casa');
    const key = crypto.randomUUID();

    const first = await postExpense(ana, casa, { expenseTime: '10:00' }, key);
    const retry = await postExpense(ana, casa, { expenseTime: '10:00' }, key);
    const other = await postExpense(ana, casa, { expenseTime: '11:00' }, key);

    expect([first.status, retry.status]).toEqual([201, 201]);
    expect((await bodyOf(retry)).data).toEqual((await bodyOf(first)).data);
    expect([other.status, await errorCode(other)]).toEqual([409, 'IDEMPOTENCY_CONFLICT']);
  });
});
