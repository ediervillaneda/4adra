import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { D1CalculationProfileRepository } from '../../src/infrastructure/d1/D1CalculationProfileRepository';

describe('D1CalculationProfileRepository (D1 local)', () => {
  it('shouldReadTheDefaultProfileRulesFromD1', async () => {
    const profile = await new D1CalculationProfileRepository(env.DB).getPublished({
      id: 'default',
      version: 1,
    });

    expect(profile).toEqual({
      id: 'default',
      version: 1,
      name: 'Predeterminado',
      splitStrategy: 'EQUAL',
      balanceStrategy: 'CLASSIC',
      settlementStrategy: 'MINIMUM_TRANSACTIONS',
      currencyStrategy: 'HISTORIC_RATE',
      roundingStrategy: 'HALF_EVEN',
    });
  });
});
