import { Expense } from '../expense/Expense';
import { Money } from '../money/Money';
import { UserId } from '../user/UserId';

/** Posición de una persona en un grupo (docs/domain/Balance.md): `balance = paid - consumed`. */
export interface MemberBalance {
  userId: UserId;
  paid: Money;
  consumed: Money;
  balance: Money;
}

export interface BalanceStrategy {
  calculate(
    currency: string,
    activeMembers: readonly UserId[],
    expenses: readonly Expense[],
  ): MemberBalance[];
}
