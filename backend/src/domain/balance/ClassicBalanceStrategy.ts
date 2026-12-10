import { Expense } from '../expense/Expense';
import { Money } from '../money/Money';
import { UserId } from '../user/UserId';
import { BalanceStrategy, MemberBalance } from './BalanceStrategy';

/**
 * Estrategia `CLASSIC`: suma lo pagado y lo consumido en los gastos activos. Devuelve a todos los
 * miembros activos y a quien ya no lo es pero aparece en algún gasto, por `UserId` ascendente.
 */
export class ClassicBalanceStrategy implements BalanceStrategy {
  calculate(
    currency: string,
    activeMembers: readonly UserId[],
    expenses: readonly Expense[],
  ): MemberBalance[] {
    const zero = Money.zero(currency);
    const totals = new Map<string, { userId: UserId; paid: Money; consumed: Money }>();
    const totalsOf = (userId: UserId): { userId: UserId; paid: Money; consumed: Money } => {
      let entry = totals.get(userId.toString());
      if (!entry) {
        entry = { userId, paid: zero, consumed: zero };
        totals.set(userId.toString(), entry);
      }
      return entry;
    };
    activeMembers.forEach(totalsOf);
    for (const expense of expenses) {
      const payer = totalsOf(expense.paidBy);
      payer.paid = payer.paid.plus(expense.amount);
      for (const share of expense.shares) {
        const participant = totalsOf(share.userId);
        participant.consumed = participant.consumed.plus(share.amount);
      }
    }
    return [...totals.entries()]
      .sort(([left], [right]) => (left < right ? -1 : 1))
      .map(([, { userId, paid, consumed }]) => ({
        userId,
        paid,
        consumed,
        balance: paid.minus(consumed),
      }));
  }
}
