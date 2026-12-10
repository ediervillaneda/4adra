import { MemberBalance } from '../balance/BalanceStrategy';
import { Money } from '../money/Money';
import { UserId } from '../user/UserId';
import { SettlementStrategy, SettlementSuggestion } from './SettlementStrategy';

interface Position {
  userId: UserId;
  amount: Money;
}

function comparePositions(left: Position, right: Position): number {
  const leftId = left.userId.toString();
  const rightId = right.userId.toString();
  return right.amount.compare(left.amount) || Number(leftId > rightId) - Number(leftId < rightId);
}

/** Variante greedy de Algorithms.md para balances en moneda base cuya suma es cero. */
export class MinimumTransactionsStrategy implements SettlementStrategy {
  readonly name = 'MINIMUM_TRANSACTIONS';

  suggest(
    currency: string,
    balances: readonly Pick<MemberBalance, 'userId' | 'balance'>[],
  ): SettlementSuggestion[] {
    const zero = Money.zero(currency);
    const creditors: Position[] = [];
    const debtors: Position[] = [];
    for (const { userId, balance } of balances) {
      const sign = balance.compare(zero);
      if (sign > 0) {
        creditors.push({ userId, amount: balance });
      } else if (sign < 0) {
        debtors.push({ userId, amount: zero.minus(balance) });
      }
    }

    const suggestions: SettlementSuggestion[] = [];
    while (creditors.length > 0 && debtors.length > 0) {
      const creditor = creditors.sort(comparePositions).shift()!;
      const debtor = debtors.sort(comparePositions).shift()!;
      const comparison = creditor.amount.compare(debtor.amount);
      const amount = comparison < 0 ? creditor.amount : debtor.amount;
      suggestions.push({ fromUser: debtor.userId, toUser: creditor.userId, amount });
      if (comparison > 0) {
        creditors.push({ userId: creditor.userId, amount: creditor.amount.minus(amount) });
      } else if (comparison < 0) {
        debtors.push({ userId: debtor.userId, amount: debtor.amount.minus(amount) });
      }
    }
    return suggestions;
  }
}
