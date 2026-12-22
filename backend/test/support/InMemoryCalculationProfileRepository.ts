import {
  CalculationProfile,
  CalculationProfileRef,
} from '../../src/domain/calculation/CalculationProfile';
import { CalculationProfileRepository } from '../../src/domain/calculation/CalculationProfileRepository';

/** El perfil publicado con el que nace todo grupo (migración 0006). */
export const DEFAULT_PUBLISHED_PROFILE: CalculationProfile = {
  id: 'default',
  version: 1,
  name: 'Predeterminado',
  splitStrategy: 'EQUAL',
  balanceStrategy: 'CLASSIC',
  settlementStrategy: 'MINIMUM_TRANSACTIONS',
  currencyStrategy: 'HISTORIC_RATE',
  roundingStrategy: 'HALF_EVEN',
};

/** Perfiles publicados en memoria; los usa solo la suite de pruebas. */
export class InMemoryCalculationProfileRepository implements CalculationProfileRepository {
  constructor(private readonly profiles: CalculationProfile[]) {}

  getPublished(reference: CalculationProfileRef): Promise<CalculationProfile> {
    const profile = this.profiles.find(
      ({ id, version }) => id === reference.id && version === reference.version,
    );
    if (profile === undefined) {
      return Promise.reject(new Error('Perfil de cálculo no publicado.'));
    }
    return Promise.resolve(profile);
  }
}
