import { Money } from '../money/Money';
import { UserId } from '../user/UserId';
import { compareUserIds, SplitShare } from './EqualSplitStrategy';

export interface WeightedShare {
  userId: UserId;
  shares: number;
}

/** Reparto por partes con pesos ya validados (docs/Algorithms.md § Shares Split). */
export class SharesSplitStrategy {
  split(amount: Money, participants: readonly WeightedShare[]): SplitShare[] {
    const ordered = [...participants].sort((a, b) => compareUserIds(a.userId, b.userId));
    const amounts = amount.allocateByRoundedWeights(ordered.map(({ shares }) => BigInt(shares)));
    return ordered.map(({ userId, shares }, index) => ({
      userId,
      amount: amounts[index] as Money,
      shares,
    }));
  }
}
