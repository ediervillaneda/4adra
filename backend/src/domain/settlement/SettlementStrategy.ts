import { MemberBalance } from '../balance/BalanceStrategy';
import { Money } from '../money/Money';
import { UserId } from '../user/UserId';

export interface SettlementSuggestion {
  fromUser: UserId;
  toUser: UserId;
  amount: Money;
}

export interface SettlementStrategy {
  readonly name: string;
  suggest(
    currency: string,
    balances: readonly Pick<MemberBalance, 'userId' | 'balance'>[],
  ): SettlementSuggestion[];
}
