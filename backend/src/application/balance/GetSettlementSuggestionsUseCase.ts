import { CalculationProfileRef } from '../../domain/calculation/CalculationProfile';
import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { SettlementStrategy } from '../../domain/settlement/SettlementStrategy';
import { GetGroupBalancesUseCase } from './GetGroupBalancesUseCase';

interface SettlementSuggestionsView {
  groupId: string;
  currency: string;
  calculationProfile: CalculationProfileRef;
  strategy: string;
  basedOnCalculatedAt: string;
  suggestions: { fromUser: string; toUser: string; amount: string }[];
}

export class GetSettlementSuggestionsUseCase {
  constructor(
    private readonly groupBalances: GetGroupBalancesUseCase,
    private readonly strategy: SettlementStrategy,
  ) {}

  async execute(command: {
    actor: AuthenticatedActor;
    groupId: string;
  }): Promise<SettlementSuggestionsView> {
    const { currency, calculationProfile, calculatedAt, balances } =
      await this.groupBalances.calculate(command);
    return {
      groupId: command.groupId,
      currency,
      calculationProfile,
      strategy: this.strategy.name,
      basedOnCalculatedAt: calculatedAt,
      suggestions: this.strategy
        .suggest(currency, balances)
        .map(({ fromUser, toUser, amount }) => ({
          fromUser: fromUser.toString(),
          toUser: toUser.toString(),
          amount: amount.toString(),
        })),
    };
  }
}
