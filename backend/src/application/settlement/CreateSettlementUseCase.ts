import { ValidationException } from '../../domain/errors/ValidationException';
import { PermissionDeniedException } from '../../domain/group/errors';
import { InvalidAmountException } from '../../domain/money/errors';
import { Money } from '../../domain/money/Money';
import { Settlement } from '../../domain/settlement/Settlement';
import { SettlementException } from '../../domain/settlement/SettlementException';
import { UserId } from '../../domain/user/UserId';
import { SettlementView } from './SettlementView';
import { SettlementWriteCommand, SettlementWrites } from './SettlementWrites';

export class CreateSettlementUseCase {
  constructor(
    private readonly writes: SettlementWrites,
    private readonly generateId: () => string,
    private readonly now: () => Date,
  ) {}

  execute(command: SettlementWriteCommand & { input: unknown }): Promise<SettlementView> {
    return this.writes.execute(command, ({ currency, memberGroup, members }) => {
      const { fromUser, toUser, amount, note } = parseInput(command.input, currency);
      const fingerprint = JSON.stringify([
        'create',
        command.groupId,
        fromUser.toString(),
        toUser.toString(),
        amount.toString(),
        note,
      ]);
      return {
        fingerprint,
        resultStatus: 'PENDING',
        prepare: (): Settlement => {
          const { userId } = command.actor;
          const activeDebtor = members.some((member) => member.userId.equals(fromUser));
          if (
            activeDebtor
              ? !userId.equals(fromUser)
              : memberGroup.role !== 'OWNER' && !userId.equals(toUser)
          ) {
            throw new PermissionDeniedException();
          }
          return {
            id: this.generateId(),
            groupId: memberGroup.group.id,
            fromUser,
            toUser,
            amount,
            note,
            status: 'PENDING',
            version: 1,
            createdAt: this.now().toISOString(),
            confirmedAt: null,
          };
        },
      };
    });
  }
}

function parseInput(
  input: unknown,
  currency: string,
): Pick<Settlement, 'fromUser' | 'toUser' | 'amount' | 'note'> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ValidationException([{ field: 'body', reason: 'must_be_object' }]);
  }
  const fields: Record<string, unknown> = { ...input };
  for (const field of Object.keys(fields)) {
    if (!['fromUser', 'toUser', 'amount', 'note'].includes(field)) {
      throw new ValidationException([{ field, reason: 'unknown_field' }]);
    }
  }
  const fromUser = parseUser(fields['fromUser'], 'fromUser');
  const toUser = parseUser(fields['toUser'], 'toUser');
  if (fromUser.equals(toUser)) throw new SettlementException('SELF_SETTLEMENT');
  const rawNote = fields['note'];
  if (rawNote !== undefined && (typeof rawNote !== 'string' || rawNote.trim().length > 500)) {
    throw new ValidationException([{ field: 'note', reason: 'invalid' }]);
  }
  return {
    fromUser,
    toUser,
    amount: parseAmount(fields['amount'], currency),
    note: typeof rawNote === 'string' ? rawNote.trim() || null : null,
  };
}

function parseUser(value: unknown, field: string): UserId {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ValidationException([{ field, reason: 'required' }]);
  }
  return UserId.fromString(value);
}

function parseAmount(value: unknown, currency: string): Money {
  if (typeof value !== 'string') throw new SettlementException('INVALID_SETTLEMENT_AMOUNT');
  try {
    return Money.parsePositive(value, currency);
  } catch (error) {
    if (!(error instanceof InvalidAmountException)) throw error;
    throw new SettlementException('INVALID_SETTLEMENT_AMOUNT');
  }
}
