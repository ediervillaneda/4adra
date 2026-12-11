export interface BalanceRevision {
  expenses: readonly (readonly [id: string, version: number])[];
  confirmedSettlements: readonly string[];
}
