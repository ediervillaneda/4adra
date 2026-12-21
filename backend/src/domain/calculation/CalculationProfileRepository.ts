import { CalculationProfile, CalculationProfileRef } from './CalculationProfile';

/** Lee versiones publicadas de perfiles de cálculo; nunca las modifica (ADR-005). */
export interface CalculationProfileRepository {
  getPublished(reference: CalculationProfileRef): Promise<CalculationProfile>;
}
