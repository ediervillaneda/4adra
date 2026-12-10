import { Money } from '../money/Money';
import { compareUserIds, SplitShare } from './EqualSplitStrategy';
import { InvalidSplitException } from './errors';

/**
 * Reparto por montos exactos (docs/Algorithms.md § Exact Amount Split): cada participante trae su
 * importe y la suma tiene que ser exactamente el monto del gasto.
 */
export class ExactAmountSplitStrategy {
  split(amount: Money, shares: readonly SplitShare[]): SplitShare[] {
    const total = shares.reduce(
      (sum, share) => sum.plus(share.amount),
      Money.zero(amount.currency),
    );
    if (!total.equals(amount)) {
      throw new InvalidSplitException();
    }
    return [...shares].sort((a, b) => compareUserIds(a.userId, b.userId));
  }
}
