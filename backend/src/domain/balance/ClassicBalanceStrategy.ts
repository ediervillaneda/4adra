import { SettlementTransfer } from '../settlement/Settlement';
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
    settlements: readonly SettlementTransfer[] = [],
  ): MemberBalance[] {
    const zero = Money.zero(currency);
    const totals = new Map<string, Omit<MemberBalance, 'balance'>>();
    const totalsOf = (userId: UserId): Omit<MemberBalance, 'balance'> => {
      let entry = totals.get(userId.toString());
      if (!entry) {
        entry = { userId, paid: zero, consumed: zero, sent: zero, received: zero };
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
    for (const settlement of settlements) {
      if (settlement.status === 'CONFIRMED') {
        const sender = totalsOf(settlement.fromUser);
        const recipient = totalsOf(settlement.toUser);
        sender.sent = sender.sent.plus(settlement.amount);
        recipient.received = recipient.received.plus(settlement.amount);
      }
    }
    return [...totals.entries()]
      .sort(([left], [right]) => (left < right ? -1 : 1))
      .map(([, totals]) => ({
        ...totals,
        balance: totals.paid.minus(totals.consumed).plus(totals.sent).minus(totals.received),
      }));
  }
}
