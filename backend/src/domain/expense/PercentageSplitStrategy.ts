import { Money } from '../money/Money';
import { UserId } from '../user/UserId';
import { compareUserIds, SplitShare } from './EqualSplitStrategy';
import { InvalidSplitException } from './errors';
import { Percentage } from './Percentage';

export interface PercentageShare {
  userId: UserId;
  percentage: Percentage;
}

/**
 * Reparto por porcentajes (docs/Algorithms.md § Percentage Split): suman 100, cada parte se redondea
 * al par (HALF_EVEN) a la unidad mínima y la diferencia se ajusta de a una por `UserId` ascendente.
 */
export class PercentageSplitStrategy {
  split(amount: Money, participants: readonly PercentageShare[]): SplitShare[] {
    const total = participants.reduce((sum, { percentage }) => sum + percentage.hundredths, 0n);
    if (total !== Percentage.WHOLE) {
      throw new InvalidSplitException();
    }
    const ordered = [...participants].sort((a, b) => compareUserIds(a.userId, b.userId));
    const amounts = amount.allocateByRoundedWeights(
      ordered.map(({ percentage }) => percentage.hundredths),
    );
    return ordered.map(({ userId, percentage }, index) => ({
      userId,
      amount: amounts[index] as Money,
      percentage,
    }));
  }
}
