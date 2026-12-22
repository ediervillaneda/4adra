import { Money } from '../money/Money';
import { UserId } from '../user/UserId';
import { compareUserIds, SplitShare } from './EqualSplitStrategy';
import { InvalidSplitException } from './errors';
import { Percentage } from './Percentage';
import { PercentageSplitStrategy } from './PercentageSplitStrategy';

/** Un participante de un reparto combinado: un importe fijo o un porcentaje del saldo. */
export interface CustomParticipant {
  userId: UserId;
  amount: Money | null;
  percentage: Percentage | null;
}

/**
 * Reparto combinado (docs/Algorithms.md § Custom Split): primero los importes fijos y luego los
 * porcentajes sobre el saldo que queda, con el mismo redondeo y residuo que Percentage Split.
 */
export class CustomSplitStrategy {
  split(total: Money, participants: readonly CustomParticipant[]): SplitShare[] {
    const fixed = participants.flatMap(({ userId, amount }) =>
      amount === null ? [] : [{ userId, amount }],
    );
    const fixedTotal = fixed.reduce(
      (sum, { amount }) => sum.plus(amount),
      Money.zero(total.currency),
    );
    const percentages = participants.flatMap(({ userId, percentage }) =>
      percentage === null ? [] : [{ userId, percentage }],
    );
    const balance = total.minus(fixedTotal);
    const nothing = Money.zero(total.currency);
    // Sin porcentajes los fijos deben sumar el total; con porcentajes tiene que quedar saldo.
    const closes =
      percentages.length === 0 ? balance.equals(nothing) : balance.compare(nothing) > 0;
    if (!closes) {
      throw new InvalidSplitException();
    }
    const proportional =
      percentages.length === 0 ? [] : new PercentageSplitStrategy().split(balance, percentages);
    return [...fixed, ...proportional].sort((a, b) => compareUserIds(a.userId, b.userId));
  }
}
