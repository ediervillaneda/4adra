import { expect, it, vi } from 'vitest';
import { UserId } from '../../../../src/domain/user/UserId';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { settlementScenario } from '../../../support/settlementScenario';

it('shouldApplyOnlyConfirmedMoneyAndReplayBothWritesWithTheirOriginalKeys', async () => {
  const s = await settlementScenario();
  const command = { ...s.command, input: { ...s.paymentInput, note: ' Viaje ' } };
  const payment = await s.createSettlementUseCase.execute(command);
  expect(payment).toMatchObject({ status: 'PENDING', canConfirm: false, note: 'Viaje' });
  expect(await s.createSettlementUseCase.execute(command)).toEqual(payment);
  const confirm = { ...s.confirmation, settlementId: payment.id };
  expect(await s.listSettlementsUseCase.execute(confirm)).toEqual([
    { ...payment, canConfirm: true },
  ]);
  const confirmed = await s.confirmSettlementUseCase.execute(confirm);
  expect(confirmed).toMatchObject({ status: 'CONFIRMED', canConfirm: false, resourceVersion: 2 });
  expect(await s.confirmSettlementUseCase.execute(confirm)).toEqual(confirmed);
  expect(await s.createSettlementUseCase.execute(command)).toEqual(confirmed);
  await expect(
    s.confirmSettlementUseCase.execute({ ...confirm, idempotencyKey: crypto.randomUUID() }),
  ).rejects.toMatchObject({ code: 'STALE_VERSION' });
  await expect(
    s.confirmSettlementUseCase.execute({
      ...confirm,
      idempotencyKey: crypto.randomUUID(),
      ifMatch: '2',
    }),
  ).rejects.toMatchObject({ code: 'INVALID_SETTLEMENT_STATE' });
  expect((await s.balances.execute(command)).members).toMatchObject([
    { userId: 'usr_ana', received: '60', balance: '40' },
    { userId: 'usr_juan', sent: '60', balance: '-40' },
  ]);
});

it('shouldFailOnExhaustedSnapshotRetriesAndRecognizeAConcurrentReplay', async () => {
  const s = await settlementScenario();
  const command = { ...s.command, input: s.paymentInput };
  const save = s.settlements.save.bind(s.settlements);
  const write = vi.spyOn(s.settlements, 'save').mockResolvedValue(false);
  await expect(s.createSettlementUseCase.execute(command)).rejects.toMatchObject({
    code: 'STALE_VERSION',
  });
  expect(write).toHaveBeenCalledTimes(3);
  write.mockImplementationOnce(async (mutation) => {
    await save(mutation);
    return false;
  });
  expect(await s.createSettlementUseCase.execute(command)).toMatchObject({ status: 'PENDING' });
  await expect(
    s.createSettlementUseCase.execute({ ...command, input: { ...s.paymentInput, amount: '70' } }),
  ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  expect(s.settlements.payments.size).toBe(1);
});

it('shouldRecheckHistoryWhenAReplayWasCommittedAfterTheRead', async () => {
  const s = await settlementScenario();
  const payment = await s.createSettlementUseCase.execute({ ...s.command, input: s.paymentInput });
  const save = s.settlements.save.bind(s.settlements);
  const readMutation = vi.spyOn(s.settlements, 'findMutation');
  const findMutation = s.settlements.findMutation.bind(s.settlements);
  readMutation.mockImplementationOnce(async (actorId, key) => {
    const stored = s.settlements.payments.get(payment.id)!;
    await save({
      id: 'mutation',
      settlement: { ...stored, status: 'CONFIRMED', version: 2 },
      actorId,
      actorRole: 'OWNER',
      key,
      fingerprint: JSON.stringify(['confirm', s.groupId, payment.id, 1]),
      debtorIsActive: true,
      requestId: 'request',
      expenses: [],
      confirmedSettlements: [],
    });
    readMutation.mockRestore();
    return findMutation(actorId, key);
  });
  expect(
    await s.confirmSettlementUseCase.execute({ ...s.confirmation, settlementId: payment.id }),
  ).toMatchObject({ status: 'CONFIRMED' });
});

it('shouldRequireAnActiveMemberAndAnActiveGroupForWrites', async () => {
  const s = await settlementScenario();
  const command = { ...s.command, input: s.paymentInput };
  await s.groups.changeMemberRole(
    GroupId.fromString(s.groupId),
    s.owner.userId,
    command.actor.userId,
    'READ_ONLY',
    s.now(),
  );
  await expect(s.createSettlementUseCase.execute(command)).rejects.toMatchObject({
    code: 'PERMISSION_DENIED',
  });
  await s.groups.archive(GroupId.fromString(s.groupId), s.owner.userId, s.now());
  await expect(s.createSettlementUseCase.execute(command)).rejects.toMatchObject({
    code: 'GROUP_ARCHIVED',
  });
  await expect(
    s.listSettlementsUseCase.execute({ ...command, groupId: 'grp_ajeno' }),
  ).rejects.toMatchObject({ code: 'GROUP_NOT_FOUND' });
});

it('shouldValidateParticipantsAmountAndRequestShape', async () => {
  const s = await settlementScenario();
  const invalidInputs: [unknown, string][] = [
    [null, 'VALIDATION_ERROR'],
    [true, 'VALIDATION_ERROR'],
    [[], 'VALIDATION_ERROR'],
    [{ ...s.paymentInput, method: 'CASH' }, 'VALIDATION_ERROR'],
    [{ ...s.paymentInput, fromUser: null }, 'VALIDATION_ERROR'],
    [{ ...s.paymentInput, fromUser: ' ' }, 'VALIDATION_ERROR'],
    [{ ...s.paymentInput, note: 1 }, 'VALIDATION_ERROR'],
    [{ ...s.paymentInput, note: 'a'.repeat(501) }, 'VALIDATION_ERROR'],
    [{ ...s.paymentInput, amount: 0 }, 'INVALID_SETTLEMENT_AMOUNT'],
    [{ ...s.paymentInput, amount: '0' }, 'INVALID_SETTLEMENT_AMOUNT'],
    [{ ...s.paymentInput, toUser: 'usr_juan' }, 'SELF_SETTLEMENT'],
    [{ ...s.paymentInput, toUser: 'usr_missing' }, 'SETTLEMENT_AMOUNT_EXCEEDS_DEBT'],
    [{ ...s.paymentInput, amount: '101' }, 'SETTLEMENT_AMOUNT_EXCEEDS_DEBT'],
  ];
  for (const [input, code] of invalidInputs) {
    await expect(s.createSettlementUseCase.execute({ ...s.command, input })).rejects.toMatchObject({
      code,
    });
  }
  await expect(
    s.createSettlementUseCase.execute({ ...s.command, actor: s.owner, input: s.paymentInput }),
  ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
});

it('shouldAuthorizeFormerDebtorRegistrationAndNeverLetThePayerConfirm', async () => {
  const s = await settlementScenario();
  s.addMember(s.groupId, 'usr_third', 'Third', 'MEMBER');
  const third = { ...s.owner, userId: UserId.fromString('usr_third') };
  await expect(
    s.confirmSettlementUseCase.execute({ ...s.confirmation, settlementId: 'missing' }),
  ).rejects.toMatchObject({ code: 'SETTLEMENT_NOT_FOUND' });
  const payment = await s.createSettlementUseCase.execute({ ...s.command, input: s.paymentInput });
  for (const actor of [s.command.actor, third]) {
    await expect(
      s.confirmSettlementUseCase.execute({ ...s.confirmation, actor, settlementId: payment.id }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  }
  await s.groups.leaveGroup(GroupId.fromString(s.groupId), s.command.actor.userId, s.now());
  const command = { ...s.command, input: { ...s.paymentInput, note: ' ' } };
  await expect(
    s.createSettlementUseCase.execute({ ...command, actor: third }),
  ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  expect(await s.createSettlementUseCase.execute({ ...command, actor: s.owner })).toMatchObject({
    note: null,
  });
  await s.groups.changeMemberRole(
    GroupId.fromString(s.groupId),
    s.owner.userId,
    third.userId,
    'ADMINISTRATOR',
    s.now(),
  );
  expect(
    await s.confirmSettlementUseCase.execute({
      ...s.confirmation,
      actor: third,
      settlementId: payment.id,
    }),
  ).toMatchObject({ status: 'CONFIRMED' });
});

it.each(['READ_ONLY', 'ARCHIVED'] as const)(
  'shouldReplayBothCommittedWritesAfterTheActorOrGroupBecomes%s',
  async (restriction) => {
    const s = await settlementScenario();
    const groupId = GroupId.fromString(s.groupId);
    const create = { ...s.command, input: s.paymentInput };
    const payment = await s.createSettlementUseCase.execute(create);
    s.addMember(s.groupId, 'usr_admin', 'Admin', 'ADMINISTRATOR');
    const confirm = {
      ...s.confirmation,
      actor: { ...s.owner, userId: UserId.fromString('usr_admin') },
      settlementId: payment.id,
    };
    const confirmed = await s.confirmSettlementUseCase.execute(confirm);
    if (restriction === 'ARCHIVED') {
      await s.groups.archive(groupId, s.owner.userId, s.now());
    } else {
      for (const { userId } of [create.actor, confirm.actor]) {
        await s.groups.changeMemberRole(groupId, s.owner.userId, userId, 'READ_ONLY', s.now());
      }
    }

    expect(await s.createSettlementUseCase.execute(create)).toEqual(confirmed);
    expect(await s.confirmSettlementUseCase.execute(confirm)).toEqual(confirmed);
    await expect(
      s.createSettlementUseCase.execute({ ...create, input: { ...s.paymentInput, amount: '70' } }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    await expect(
      s.confirmSettlementUseCase.execute({ ...confirm, ifMatch: '2' }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    const code = restriction === 'ARCHIVED' ? 'GROUP_ARCHIVED' : 'PERMISSION_DENIED';
    await expect(
      s.confirmSettlementUseCase.execute({ ...confirm, idempotencyKey: crypto.randomUUID() }),
    ).rejects.toMatchObject({ code });
    if (restriction === 'READ_ONLY') {
      await s.groups.leaveGroup(groupId, create.actor.userId, s.now());
      await expect(s.createSettlementUseCase.execute(create)).rejects.toMatchObject({
        code: 'GROUP_NOT_FOUND',
      });
    }
  },
);
