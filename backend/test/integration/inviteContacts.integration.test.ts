import { describe, it, expect } from 'vitest';
import { env, SELF } from 'cloudflare:test';
import { API, createGroupAs, joinAsMember, signIn } from './groupScenario';

describe('Contactos para invitar (Worker + D1 + Better Auth)', () => {
  it('shouldSuggestContactsFromOtherGroupsOnlyToWhoCanInvite', async () => {
    const ana = await signIn('ana.contactos@example.com', 'Ana');
    const juan = await signIn('juan.contactos@example.com', 'Juan');
    await env.DB.prepare('INSERT OR IGNORE INTO allowed_emails (email, created_at) VALUES (?, ?)')
      .bind('juan.contactos@example.com', '2026-11-12T00:00:00.000Z')
      .run();
    const viaje = await createGroupAs(ana, 'Viaje');
    await joinAsMember(ana, juan, viaje);
    const casa = await createGroupAs(ana, 'Casa');
    const url = `${API}/groups/${casa}/members/contacts`;

    const response = await SELF.fetch(url, { headers: { cookie: ana.cookie } });

    expect(response.status).toBe(200);
    const body: { data: unknown } = await response.json();
    expect(body.data).toEqual([{ displayName: 'Juan', email: 'juan.contactos@example.com' }]);
    expect((await SELF.fetch(url, { headers: { cookie: juan.cookie } })).status).toBe(404);
  });
});
