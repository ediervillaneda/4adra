import {
  CalculationProfile,
  CalculationProfileRef,
} from '../../domain/calculation/CalculationProfile';
import { CalculationProfileRepository } from '../../domain/calculation/CalculationProfileRepository';

interface CalculationProfileRow {
  id: string;
  version: number;
  name: string;
  split_strategy: string;
  balance_strategy: string;
  settlement_strategy: string;
  currency_strategy: string;
  rounding_strategy: string;
}

/** Lee las versiones publicadas de `calculation_profiles` (migración 0006). */
export class D1CalculationProfileRepository implements CalculationProfileRepository {
  constructor(private readonly database: D1Database) {}

  async getPublished(reference: CalculationProfileRef): Promise<CalculationProfile> {
    const row = await this.database
      .prepare(
        `SELECT id, version, name, split_strategy, balance_strategy, settlement_strategy,
                currency_strategy, rounding_strategy
         FROM calculation_profiles WHERE id = ? AND version = ?`,
      )
      .bind(reference.id, reference.version)
      .first<CalculationProfileRow>();
    if (row === null) {
      throw new Error(`Perfil de cálculo no publicado: ${reference.id} v${reference.version}.`);
    }
    return {
      id: row.id,
      version: row.version,
      name: row.name,
      splitStrategy: row.split_strategy,
      balanceStrategy: row.balance_strategy,
      settlementStrategy: row.settlement_strategy,
      currencyStrategy: row.currency_strategy,
      roundingStrategy: row.rounding_strategy,
    };
  }
}
