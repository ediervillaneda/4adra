import { describe, it, expect } from 'vitest';
import { SELF } from 'cloudflare:test';
import { API, createGroupAs, signIn } from './groupScenario';

describe('GET /groups/{groupId}/calculation-profile (Worker + D1 local)', () => {
  it('shouldAnswerTheGroupProfileOverHttpToAMemberAndNotFoundToAnOutsider', async () => {
    const ana = await signIn('ana.reglas@example.com', 'Ana');
    const ajena = await signIn('ajena.reglas@example.com', 'Ajena');
    const casa = await createGroupAs(ana, 'Casa');

    const asMember = await SELF.fetch(`${API}/groups/${casa}/calculation-profile`, {
      headers: { cookie: ana.cookie },
    });
    const asOutsider = await SELF.fetch(`${API}/groups/${casa}/calculation-profile`, {
      headers: { cookie: ajena.cookie },
    });

    expect(asMember.status).toBe(200);
    const memberBody: { data: unknown } = await asMember.json();
    expect(memberBody.data).toEqual({
      id: 'default',
      version: 1,
      name: 'Predeterminado',
      splitStrategy: 'EQUAL',
      balanceStrategy: 'CLASSIC',
      settlementStrategy: 'MINIMUM_TRANSACTIONS',
      currencyStrategy: 'HISTORIC_RATE',
      roundingStrategy: 'HALF_EVEN',
    });
    expect(asOutsider.status).toBe(404);
    const outsiderBody: { error: { code: string } } = await asOutsider.json();
    expect(outsiderBody.error.code).toBe('GROUP_NOT_FOUND');
  });
});
