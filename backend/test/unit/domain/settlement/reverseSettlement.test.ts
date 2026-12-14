import { describe, it, expect } from 'vitest';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { Money } from '../../../../src/domain/money/Money';
import { isVoidable, reverseSettlement } from '../../../../src/domain/settlement/reverseSettlement';
import { Settlement } from '../../../../src/domain/settlement/Settlement';
import { UserId } from '../../../../src/domain/user/UserId';

const PAID: Settlement = {
  id: 'set_1',
  groupId: GroupId.fromString('grp_1'),
  fromUser: UserId.fromString('usr_juan'),
  toUser: UserId.fromString('usr_ana'),
  amount: Money.parse('50', 'COP'),
  note: 'Viaje',
  status: 'CONFIRMED',
  version: 2,
  createdAt: '2026-11-12T10:00:00.000Z',
  confirmedAt: '2026-11-12T11:00:00.000Z',
};
const AT = '2026-11-13T10:00:00.000Z';

describe('reverseSettlement', () => {
  it('shouldReturnAConfirmedPaymentInTheOppositeDirectionForTheSameAmount', () => {
    const reversal = reverseSettlement(PAID, [PAID], 'set_2', AT);

    expect(reversal).toMatchObject({
      id: 'set_2',
      fromUser: PAID.toUser,
      toUser: PAID.fromUser,
      amount: PAID.amount,
      status: 'CONFIRMED',
      reversesId: 'set_1',
    });
  });

  it('shouldRejectPendingVoidedAndReversalPayments', () => {
    const reversal = reverseSettlement(PAID, [PAID], 'set_2', AT);

    for (const [payment, all] of [
      [{ ...PAID, status: 'PENDING' }, [PAID]],
      [PAID, [PAID, reversal]],
      [reversal, [PAID, reversal]],
    ] as const) {
      expect(isVoidable(payment, all)).toBe(false);
      expect(() => reverseSettlement(payment, all, 'set_3', AT)).toThrow(
        expect.objectContaining({ code: 'SETTLEMENT_NOT_VOIDABLE' }),
      );
    }
  });
});
