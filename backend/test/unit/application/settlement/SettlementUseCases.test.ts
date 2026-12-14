import { SettlementWrites } from '../../../../src/application/settlement/SettlementWrites';
import { VoidSettlementUseCase } from '../../../../src/application/settlement/VoidSettlementUseCase';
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
    { ...payment, canConfirm: true, canCancel: false, canReject: true },
  ]);
  const confirmed = await s.confirmSettlementUseCase.execute(confirm);
  expect(confirmed).toMatchObject({ status: 'CONFIRMED', canConfirm: false, resourceVersion: 2 });
  expect(await s.confirmSettlementUseCase.execute(confirm)).toEqual(confirmed);
  // Quien registró el pago no puede anularlo.
  expect(await s.createSettlementUseCase.execute(command)).toEqual({
    ...confirmed,
    canVoid: false,
  });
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
      occurredAt: s.now().toISOString(),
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
  await s.leaveWithFormerDebt();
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

    // Los datos se repiten; los permisos son los de ahora.
    const replayed = { ...confirmed, canVoid: false };
    expect(await s.createSettlementUseCase.execute(create)).toEqual(replayed);
    expect(await s.confirmSettlementUseCase.execute(confirm)).toEqual(replayed);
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
      await s.clearRemainingBalance();
      await s.leave.execute(create);
      await expect(s.createSettlementUseCase.execute(create)).rejects.toMatchObject({
        code: 'GROUP_NOT_FOUND',
      });
    }
  },
);

it('shouldDiscardWithoutAllowanceAndReplayBothTerminalResultsAfterRestrictionsChange', async () => {
  const s = await settlementScenario();
  const create = { ...s.command, input: s.paymentInput };
  const [toConfirm, toCancel, toReject] = [
    await s.createSettlementUseCase.execute({ ...create, idempotencyKey: crypto.randomUUID() }),
    await s.createSettlementUseCase.execute(create),
    await s.createSettlementUseCase.execute({ ...create, idempotencyKey: crypto.randomUUID() }),
  ];
  await s.confirmSettlementUseCase.execute({ ...s.confirmation, settlementId: toConfirm.id });
  const cancel = {
    ...s.command,
    idempotencyKey: crypto.randomUUID(),
    ifMatch: '1',
    settlementId: toCancel.id,
  };
  const reject = {
    ...s.confirmation,
    idempotencyKey: crypto.randomUUID(),
    settlementId: toReject.id,
  };

  await expect(
    s.cancelSettlementUseCase.execute({ ...cancel, settlementId: 'missing' }),
  ).rejects.toMatchObject({ code: 'SETTLEMENT_NOT_FOUND' });
  await expect(
    s.cancelSettlementUseCase.execute({ ...cancel, ifMatch: '2' }),
  ).rejects.toMatchObject({
    code: 'STALE_VERSION',
  });
  await expect(
    s.rejectSettlementUseCase.execute({ ...reject, actor: s.command.actor }),
  ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });

  const before = (await s.balances.execute(s.command)).members;
  const cancelled = await s.cancelSettlementUseCase.execute(cancel);
  const rejected = await s.rejectSettlementUseCase.execute(reject);
  expect(cancelled).toMatchObject({ status: 'CANCELLED', resourceVersion: 2 });
  expect(rejected).toMatchObject({ status: 'REJECTED', resourceVersion: 2 });
  expect((await s.balances.execute(s.command)).members).toEqual(before);
  await expect(
    s.cancelSettlementUseCase.execute({
      ...cancel,
      ifMatch: '2',
      idempotencyKey: crypto.randomUUID(),
    }),
  ).rejects.toMatchObject({ code: 'INVALID_SETTLEMENT_STATE' });
  await expect(s.confirmSettlementUseCase.execute(reject)).rejects.toMatchObject({
    code: 'IDEMPOTENCY_CONFLICT',
  });

  const groupId = GroupId.fromString(s.groupId);
  await s.groups.changeMemberRole(
    groupId,
    s.owner.userId,
    cancel.actor.userId,
    'READ_ONLY',
    s.now(),
  );
  expect(await s.cancelSettlementUseCase.execute(cancel)).toEqual(cancelled);
  expect(await s.createSettlementUseCase.execute(create)).toEqual(cancelled);
  await s.groups.archive(groupId, s.owner.userId, s.now());
  expect(await s.rejectSettlementUseCase.execute(reject)).toEqual(rejected);
});

it('shouldExposeCancellationOnlyToThePayerOrTheRecipientAndOwnersForAFormerPayer', async () => {
  const s = await settlementScenario();
  const groupId = GroupId.fromString(s.groupId);
  s.addMember(s.groupId, 'usr_other_owner', 'Owner2', 'OWNER');
  s.addMember(s.groupId, 'usr_third', 'Third', 'MEMBER');
  const otherOwner = { ...s.owner, userId: UserId.fromString('usr_other_owner') };
  const third = { ...s.owner, userId: UserId.fromString('usr_third') };
  const payment = await s.createSettlementUseCase.execute({ ...s.command, input: s.paymentInput });
  const cancel = { ...s.confirmation, actor: otherOwner, settlementId: payment.id };

  expect(payment.canCancel).toBe(true);
  await expect(s.cancelSettlementUseCase.execute(cancel)).rejects.toMatchObject({
    code: 'PERMISSION_DENIED',
  });
  await s.leaveWithFormerDebt();
  for (const [actor, canCancel] of [
    [s.owner, true],
    [otherOwner, true],
    [third, false],
  ] as const) {
    expect(await s.listSettlementsUseCase.execute({ ...cancel, actor })).toMatchObject([
      { canCancel },
    ]);
  }
  await expect(
    s.cancelSettlementUseCase.execute({ ...cancel, actor: third }),
  ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  expect(await s.cancelSettlementUseCase.execute(cancel)).toMatchObject({ status: 'CANCELLED' });
  const next = await s.createSettlementUseCase.execute({
    ...s.command,
    actor: s.owner,
    idempotencyKey: crypto.randomUUID(),
    input: s.paymentInput,
  });
  await s.groups.changeMemberRole(groupId, s.owner.userId, third.userId, 'READ_ONLY', s.now());
  expect(await s.listSettlementsUseCase.execute({ ...cancel, actor: third })).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: next.id, canCancel: false, canReject: false }),
    ]),
  );
  await s.groups.archive(groupId, s.owner.userId, s.now());
  expect(await s.listSettlementsUseCase.execute(cancel)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: next.id, canCancel: false, canReject: false }),
    ]),
  );
});

it('shouldVoidOnlyAConfirmedPaymentOnceAndOnlyByWhoCanConfirmIt', async () => {
  const s = await settlementScenario();
  const create = { ...s.command, input: s.paymentInput };
  const payment = await s.createSettlementUseCase.execute(create);
  const confirm = { ...s.confirmation, settlementId: payment.id };
  await s.confirmSettlementUseCase.execute(confirm);
  const voiding = new VoidSettlementUseCase(
    new SettlementWrites(s.balances, s.settlements, () => crypto.randomUUID()),
    () => 'set_reversal',
    s.now,
  );
  const request = { ...confirm, ifMatch: '2', idempotencyKey: crypto.randomUUID() };

  await expect(voiding.execute({ ...request, actor: create.actor })).rejects.toMatchObject({
    code: 'PERMISSION_DENIED',
  });
  await expect(voiding.execute({ ...request, ifMatch: '1' })).rejects.toMatchObject({
    code: 'STALE_VERSION',
  });
  await expect(voiding.execute({ ...request, settlementId: 'set_nada' })).rejects.toMatchObject({
    code: 'SETTLEMENT_NOT_FOUND',
  });
  const reversal = await voiding.execute(request);

  expect(reversal).toMatchObject({ reversesId: payment.id, canVoid: false });
  expect(await voiding.execute(request)).toEqual(reversal);
  await expect(
    voiding.execute({ ...request, idempotencyKey: crypto.randomUUID() }),
  ).rejects.toMatchObject({ code: 'SETTLEMENT_NOT_VOIDABLE' });
});

it('shouldNotVoidAPaymentWhoseParticipantAlreadyLeft', async () => {
  const s = await settlementScenario();
  const create = { ...s.command, input: s.paymentInput };
  const payment = await s.createSettlementUseCase.execute(create);
  const confirm = { ...s.confirmation, settlementId: payment.id };
  await s.confirmSettlementUseCase.execute(confirm);
  await s.clearRemainingBalance();
  await s.leave.execute(create);
  const voiding = new VoidSettlementUseCase(
    new SettlementWrites(s.balances, s.settlements, () => crypto.randomUUID()),
    () => 'set_reversal',
    s.now,
  );

  await expect(
    voiding.execute({ ...confirm, ifMatch: '2', idempotencyKey: crypto.randomUUID() }),
  ).rejects.toMatchObject({ code: 'SETTLEMENT_NOT_VOIDABLE' });
});
