import { describe, it, expect } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import { API, Person, errorCode, signIn } from './groupScenario';

function createGroup(person: Person, key: string, name = 'Casa'): Promise<Response> {
  return SELF.fetch(`${API}/groups`, {
    method: 'POST',
    headers: { cookie: person.cookie, 'content-type': 'application/json', 'idempotency-key': key },
    body: JSON.stringify({ name, defaultCurrency: 'COP' }),
  });
}

describe('Idempotencia al crear un grupo (Worker + D1 + Better Auth)', () => {
  it('shouldReturnTheSameGroupOnRetryAndRejectTheKeyWithOtherContent', async () => {
    const ana = await signIn('ana.grupo-repetido@example.com', 'Ana');
    const key = crypto.randomUUID();

    const [first, retry] = [await createGroup(ana, key), await createGroup(ana, key)];
    const other = await createGroup(ana, key, 'Otro');

    expect([first.status, retry.status]).toEqual([201, 201]);
    expect((await retry.json<{ data: unknown }>()).data).toEqual(
      (await first.json<{ data: unknown }>()).data,
    );
    expect([other.status, await errorCode(other)]).toEqual([409, 'IDEMPOTENCY_CONFLICT']);
    const stored = await env.DB.prepare(
      `SELECT COUNT(*) AS total FROM groups g JOIN users u ON u.id = g.created_by
       WHERE u.email = ?`,
    )
      .bind('ana.grupo-repetido@example.com')
      .first<{ total: number }>();
    expect(stored?.total).toBe(1);
  });

  it('shouldRejectAKeyThatIsNotAUuid', async () => {
    const ana = await signIn('ana.clave-mala@example.com', 'Ana');

    const response = await createGroup(ana, 'abc');

    expect([response.status, await errorCode(response)]).toEqual([400, 'VALIDATION_ERROR']);
  });
});
