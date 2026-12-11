import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { IdempotencyConflictException } from '../../domain/expense/errors';
import { GroupArchivedException, PermissionDeniedException } from '../../domain/group/errors';
import { MemberBalance } from '../../domain/balance/BalanceStrategy';
import { Money } from '../../domain/money/Money';
import { Settlement } from '../../domain/settlement/Settlement';
import { SettlementException } from '../../domain/settlement/SettlementException';
import { SettlementRepository } from '../../domain/settlement/SettlementRepository';
import { GetGroupBalancesUseCase } from '../balance/GetGroupBalancesUseCase';
import { validateIdempotencyKey } from '../expense/expenseRequest';
import { SettlementView, toSettlementView } from './SettlementView';

export interface SettlementWriteCommand {
  actor: AuthenticatedActor;
  groupId: string;
  idempotencyKey: string | undefined;
  requestId: string;
}

type Snapshot = Awaited<ReturnType<GetGroupBalancesUseCase['calculate']>>;
type SettlementRequest = {
  fingerprint: string;
  resultStatus: Settlement['status'];
  prepare: () => Settlement;
};

export class SettlementWrites {
  constructor(
    private readonly balances: GetGroupBalancesUseCase,
    private readonly repository: SettlementRepository,
    private readonly generateId: () => string,
  ) {}

  async execute(
    command: SettlementWriteCommand,
    request: (snapshot: Snapshot) => SettlementRequest,
  ): Promise<SettlementView> {
    const { actor, idempotencyKey, requestId } = command;
    // Si el batch pierde una carrera, se vuelven a evaluar los permisos y saldos vigentes.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const snapshot = await this.balances.calculate(command);
      const { memberGroup, balances, members, expenses, settlements, calculatedAt } = snapshot;
      const key = validateIdempotencyKey(idempotencyKey);
      const { fingerprint, resultStatus, prepare } = request(snapshot);
      const replay = await this.repository.findMutation(actor.userId, key);
      if (replay) {
        if (replay.fingerprint !== fingerprint) throw new IdempotencyConflictException();
        const stored = settlements.find(({ id }) => id === replay.settlementId);
        if (stored && (stored.status === resultStatus || resultStatus === 'PENDING')) {
          return toSettlementView(stored, actor.userId, memberGroup, members);
        }
        continue;
      }

      if (memberGroup.group.status !== 'ACTIVE') throw new GroupArchivedException();
      if (memberGroup.role === 'READ_ONLY') throw new PermissionDeniedException();

      const settlement = prepare();
      if (resultStatus === 'PENDING' || resultStatus === 'CONFIRMED') {
        validateAllowance(settlement, balances);
      }
      const debtorIsActive = members.some(({ userId }) => userId.equals(settlement.fromUser));
      const written = await this.repository.save({
        id: this.generateId(),
        settlement,
        actorId: actor.userId,
        actorRole: memberGroup.role,
        debtorIsActive,
        key,
        fingerprint,
        requestId,
        occurredAt:
          settlement.confirmedAt ??
          (resultStatus === 'PENDING' ? settlement.createdAt : calculatedAt),
        expenses: expenses
          .map(({ id, version }) => [id.toString(), version] as const)
          .sort(([left], [right]) => (left < right ? -1 : Number(left > right))),
        confirmedSettlements: settlements
          .filter(({ status }) => status === 'CONFIRMED')
          .map(({ id }) => id)
          .sort(),
      });
      if (written) return toSettlementView(settlement, actor.userId, memberGroup, members);
    }
    throw new SettlementException('STALE_VERSION');
  }
}

function validateAllowance(settlement: Settlement, balances: MemberBalance[]): void {
  const { fromUser, toUser, amount } = settlement;
  const debt = balances.find(({ userId }) => userId.equals(fromUser))?.balance;
  const credit = balances.find(({ userId }) => userId.equals(toUser))?.balance;
  if (
    !debt ||
    !credit ||
    debt.plus(amount).compare(Money.zero(amount.currency)) > 0 ||
    credit.compare(amount) < 0
  ) {
    throw new SettlementException('SETTLEMENT_AMOUNT_EXCEEDS_DEBT');
  }
}
