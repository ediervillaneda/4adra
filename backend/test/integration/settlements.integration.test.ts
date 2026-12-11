import { env, SELF } from 'cloudflare:test';
import { expect, it } from 'vitest';
import {
  API,
  createGroupAs,
  deleteMember,
  errorCode,
  joinAsMember,
  patchRole,
  Person,
  signIn,
} from './groupScenario';

let scenarioNumber = 0;

interface SettlementScenario {
  owner: Person;
  debtor: Person;
  creditor: Person;
  third: Person;
  group: string;
  expenseId: string;
  request(actor: Person, path: string, init?: RequestInit): Promise<Response>;
  expense(paidBy?: Person, participant?: Person, amount?: string): Promise<Response>;
  create(
    actor?: Person,
    amount?: string,
    from?: Person,
    to?: Person,
    key?: string,
  ): Promise<Response>;
  confirm(id: string, actor?: Person, version?: string, key?: string): Promise<Response>;
  history(actor?: Person): Promise<Response>;
  pending(): Promise<Payment>;
}

async function scenario(): Promise<SettlementScenario> {
  const number = ++scenarioNumber;
  const owner = await signIn(`owner.settlement.${number}@example.com`, 'Owner');
  const debtor = await signIn(`debtor.settlement.${number}@example.com`, 'Debtor');
  const creditor = await signIn(`creditor.settlement.${number}@example.com`, 'Creditor');
  const third = await signIn(`third.settlement.${number}@example.com`, 'Third');
  const group = await createGroupAs(owner, 'Viaje');
  for (const person of [debtor, creditor, third]) await joinAsMember(owner, person, group);
  const request = (actor: Person, path: string, init: RequestInit = {}): Promise<Response> =>
    SELF.fetch(`${API}/groups/${group}/${path}`, {
      ...init,
      headers: { cookie: actor.cookie, ...init.headers },
    });
  const expense = (paidBy = creditor, participant = debtor, amount = '100'): Promise<Response> =>
    request(owner, 'expenses', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({
        title: 'Viaje',
        paidBy: paidBy.userId,
        amount,
        currency: 'COP',
        expenseDate: '2026-11-17T00:00:00Z',
        split: { type: 'EQUAL', participants: [{ userId: participant.userId }] },
      }),
    });
  const expenseResponse = await expense();
  expect(expenseResponse.status).toBe(201);
  const { id: expenseId } = await body<{ id: string }>(expenseResponse);
  const create = (
    actor = debtor,
    amount = '60',
    from = debtor,
    to = creditor,
    key = crypto.randomUUID(),
  ): Promise<Response> =>
    request(actor, 'settlements', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': key },
      body: JSON.stringify({ fromUser: from.userId, toUser: to.userId, amount, note: 'Viaje' }),
    });
  const confirm = (
    id: string,
    actor = creditor,
    version = '1',
    key = crypto.randomUUID(),
  ): Promise<Response> =>
    request(actor, `settlements/${id}/confirm`, {
      method: 'POST',
      headers: { 'if-match': version, 'idempotency-key': key },
    });
  const history = (actor = owner): Promise<Response> => request(actor, 'settlements');
  const pending = async (): Promise<Payment> => {
    const response = await create();
    expect(response.status).toBe(201);
    return body<Payment>(response);
  };
  return {
    owner,
    debtor,
    creditor,
    third,
    group,
    request,
    expense,
    expenseId,
    create,
    confirm,
    history,
    pending,
  };
}

interface Payment {
  id: string;
  status: string;
  resourceVersion: number;
}

async function body<T>(response: Response): Promise<T> {
  const envelope: { data: T } = await response.json();
  return envelope.data;
}

async function rejects(response: Response, status: number, code: string): Promise<void> {
  expect(response.status).toBe(status);
  expect(await errorCode(response)).toBe(code);
}

function audit(id: string, operation: string): Promise<number | null> {
  return env.DB.prepare(
    'SELECT count(*) AS total FROM audit_logs WHERE entity_id = ? AND operation = ?',
  )
    .bind(id, operation)
    .first<number>('total');
}

it('shouldRecordPendingPaymentWithoutChangingBalancesAndAuditCreation', async () => {
  const s = await scenario();
  const before = await body<{ members: unknown[] }>(await s.request(s.owner, 'balances'));
  const payment = await s.pending();
  expect(payment).toMatchObject({ status: 'PENDING', resourceVersion: 1 });
  expect(await body(await s.history(s.debtor))).toEqual([expect.objectContaining(payment)]);
  expect(await body(await s.request(s.owner, 'balances'))).toMatchObject({
    members: before.members,
  });
  expect(await audit(payment.id, 'SettlementCreated')).toBe(1);
});

it('shouldReplayCreationAndRejectReusedKeyWithDifferentContent', async () => {
  const s = await scenario();
  const key = crypto.randomUUID();
  const first = await body<Payment>(await s.create(s.debtor, '60', s.debtor, s.creditor, key));
  expect(await body(await s.create(s.debtor, '60', s.debtor, s.creditor, key))).toMatchObject({
    id: first.id,
  });
  await rejects(
    await s.create(s.debtor, '61', s.debtor, s.creditor, key),
    409,
    'IDEMPOTENCY_CONFLICT',
  );
  expect(await body(await s.history())).toHaveLength(1);
  expect(await audit(first.id, 'SettlementCreated')).toBe(1);
});

it('shouldRejectAmountAboveCurrentDebt', async () => {
  const s = await scenario();
  expect((await s.expense(s.creditor, s.third, '50')).status).toBe(201);
  await rejects(await s.create(s.debtor, '101'), 409, 'SETTLEMENT_AMOUNT_EXCEEDS_DEBT');
});
it('shouldRejectAmountAboveCurrentCredit', async () => {
  const s = await scenario();
  expect((await s.expense(s.third, s.debtor, '50')).status).toBe(201);
  await rejects(await s.create(s.debtor, '101'), 409, 'SETTLEMENT_AMOUNT_EXCEEDS_DEBT');
});
it('shouldRejectNonPositiveAmountsAndSelfPayment', async () => {
  const s = await scenario();
  for (const amount of ['0', '-1'])
    await rejects(await s.create(s.debtor, amount), 400, 'INVALID_SETTLEMENT_AMOUNT');
  await rejects(await s.create(s.debtor, '1', s.debtor, s.debtor), 400, 'SELF_SETTLEMENT');
});
it('shouldForbidRecordingForAnotherActiveMember', async () => {
  const s = await scenario();
  for (const actor of [s.owner, s.creditor, s.third]) {
    await rejects(await s.create(actor), 403, 'PERMISSION_DENIED');
  }
});
it('shouldLetRecipientAndOwnerRecordForAFormerDebtor', async () => {
  const s = await scenario();
  expect((await deleteMember(s.owner, s.group, s.debtor.userId)).status).toBe(200);
  await rejects(await s.create(s.third), 403, 'PERMISSION_DENIED');
  expect((await s.create(s.creditor)).status).toBe(201);
  const response = await s.create(s.owner);
  expect(response.status).toBe(201);
  expect((await s.confirm((await body<Payment>(response)).id, s.owner)).status).toBe(200);
});
it('shouldAllowReadOnlyHistoryAndRejectBothWrites', async () => {
  const s = await scenario();
  const payment = await s.pending();
  for (const person of [s.debtor, s.creditor]) {
    expect((await patchRole(s.owner, s.group, person.userId, 'READ_ONLY')).status).toBe(200);
    expect((await s.history(person)).status).toBe(200);
  }
  await rejects(await s.create(), 403, 'PERMISSION_DENIED');
  await rejects(await s.confirm(payment.id), 403, 'PERMISSION_DENIED');
});
it('shouldAllowArchivedHistoryAndRejectBothWrites', async () => {
  const s = await scenario();
  const payment = await s.pending();
  expect((await s.request(s.owner, 'archive', { method: 'POST' })).status).toBe(200);
  expect((await s.history()).status).toBe(200);
  await rejects(await s.create(), 409, 'GROUP_ARCHIVED');
  await rejects(await s.confirm(payment.id), 409, 'GROUP_ARCHIVED');
});
it('shouldHideGroupFromOutsidersOnEverySettlementRoute', async () => {
  const s = await scenario();
  const payment = await s.pending();
  const outsider = await signIn('outside.settlement@example.com', 'Outsider');
  for (const response of [
    await s.history(outsider),
    await s.create(outsider),
    await s.confirm(payment.id, outsider),
  ]) {
    await rejects(response, 404, 'GROUP_NOT_FOUND');
  }
});
it('shouldLetRecipientOwnerAndAdministratorConfirmAndReduceDebtAndSuggestions', async () => {
  const s = await scenario();
  expect((await patchRole(s.owner, s.group, s.third.userId, 'ADMINISTRATOR')).status).toBe(200);
  for (const actor of [s.creditor, s.owner, s.third]) {
    const response = await s.create(s.debtor, '20');
    expect(response.status).toBe(201);
    const payment = await body<Payment>(response);
    const confirmed = await s.confirm(payment.id, actor);
    expect(confirmed.status).toBe(200);
    expect(await body(confirmed)).toMatchObject({ status: 'CONFIRMED', resourceVersion: 2 });
    expect(await audit(payment.id, 'SettlementConfirmed')).toBe(1);
  }
  const { members } = await body<{ members: { userId: string; balance: string }[] }>(
    await s.request(s.owner, 'balances'),
  );
  expect(members.find(({ userId }) => userId === s.debtor.userId)).toMatchObject({
    paid: '0',
    consumed: '100',
    sent: '60',
    received: '0',
    balance: '-40',
  });
  expect(members.find(({ userId }) => userId === s.creditor.userId)).toMatchObject({
    received: '60',
    balance: '40',
  });
  expect(await body(await s.request(s.owner, 'settlement-suggestions'))).toMatchObject({
    suggestions: [{ fromUser: s.debtor.userId, toUser: s.creditor.userId, amount: '40' }],
  });
});
it('shouldForbidConfirmationByPayerEvenAsOwnerAndByThirdPartyMember', async () => {
  const s = await scenario();
  const payment = await s.pending();
  expect((await patchRole(s.owner, s.group, s.debtor.userId, 'OWNER')).status).toBe(200);
  await rejects(await s.confirm(payment.id, s.debtor), 403, 'PERMISSION_DENIED');
  await rejects(await s.confirm(payment.id, s.third), 403, 'PERMISSION_DENIED');
});
it('shouldRejectStaleVersionAndReplayConfirmationWithoutDeductingTwice', async () => {
  const s = await scenario();
  const payment = await s.pending();
  await rejects(await s.confirm(payment.id, s.creditor, '2'), 409, 'STALE_VERSION');
  const key = crypto.randomUUID();
  expect((await s.confirm(payment.id, s.creditor, '1', key)).status).toBe(200);
  expect((await s.confirm(payment.id, s.creditor, '1', key)).status).toBe(200);
  await rejects(await s.confirm(payment.id), 409, 'STALE_VERSION');
  await rejects(await s.confirm(payment.id, s.creditor, '2'), 409, 'INVALID_SETTLEMENT_STATE');
  expect(await audit(payment.id, 'SettlementConfirmed')).toBe(1);
});
it('shouldKeepPaymentPendingWhenExpenseDeletionReducesDebt', async () => {
  const s = await scenario();
  const payment = await s.pending();
  expect(
    (
      await s.request(s.owner, `expenses/${s.expenseId}`, {
        method: 'DELETE',
        headers: { 'if-match': '1' },
      })
    ).status,
  ).toBe(200);
  await rejects(await s.confirm(payment.id), 409, 'SETTLEMENT_AMOUNT_EXCEEDS_DEBT');
  expect(await body(await s.history())).toMatchObject([{ id: payment.id, status: 'PENDING' }]);
});
it('shouldApplyOnlyOneOfTwoConcurrentConfirmationsThatTogetherExceedDebt', async () => {
  const s = await scenario();
  const first = await s.pending();
  const second = await s.pending();
  const responses = await Promise.all([s.confirm(first.id), s.confirm(second.id)]);
  expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect(await errorCode(responses.find(({ status }) => status === 409)!)).toBe(
    'SETTLEMENT_AMOUNT_EXCEEDS_DEBT',
  );
  const payments = await body<Payment[]>(await s.history());
  expect(payments.map(({ status }) => status).sort()).toEqual(['CONFIRMED', 'PENDING']);
  const { members } = await body<{ members: { userId: string; balance: string }[] }>(
    await s.request(s.owner, 'balances'),
  );
  expect(members.find(({ userId }) => userId === s.debtor.userId)?.balance).toBe('-40');
});

function discard(
  s: SettlementScenario,
  action: 'cancel' | 'reject',
  payment: Payment,
  actor: Person,
  version = '1',
  key = crypto.randomUUID(),
): Promise<Response> {
  return s.request(actor, `settlements/${payment.id}/${action}`, {
    method: 'POST',
    headers: { 'if-match': version, 'idempotency-key': key },
  });
}

it('shouldLetPayerCancelWithoutDebtOrBalanceChangesAndAuditTheTransition', async () => {
  const s = await scenario();
  const payment = await s.pending();
  expect(
    (
      await s.request(s.owner, `expenses/${s.expenseId}`, {
        method: 'DELETE',
        headers: { 'if-match': '1' },
      })
    ).status,
  ).toBe(200);
  const financialState = async (): Promise<{ balances: unknown[]; suggestions: unknown[] }> => ({
    balances: (await body<{ members: unknown[] }>(await s.request(s.owner, 'balances'))).members,
    suggestions: (
      await body<{ suggestions: unknown[] }>(await s.request(s.owner, 'settlement-suggestions'))
    ).suggestions,
  });
  const before = await financialState();
  expect(await body(await s.history(s.debtor))).toMatchObject([
    { canCancel: true, canReject: false },
  ]);
  const response = await discard(s, 'cancel', payment, s.debtor);
  expect(response.status).toBe(200);
  expect(await body(response)).toMatchObject({
    status: 'CANCELLED',
    resourceVersion: 2,
    confirmedAt: null,
  });
  expect(await body(await s.history())).toMatchObject([
    { status: 'CANCELLED', canConfirm: false, canCancel: false, canReject: false },
  ]);
  expect(await financialState()).toEqual(before);
  expect(await audit(payment.id, 'SettlementCancelled')).toBe(1);
});

it('shouldLetOnlyRecipientOrOwnerCancelForAFormerPayer', async () => {
  const s = await scenario();
  const first = await s.pending();
  const second = await s.pending();
  expect((await patchRole(s.owner, s.group, s.third.userId, 'ADMINISTRATOR')).status).toBe(200);
  expect((await deleteMember(s.owner, s.group, s.debtor.userId)).status).toBe(200);
  await rejects(await discard(s, 'cancel', first, s.third), 403, 'PERMISSION_DENIED');
  await rejects(await discard(s, 'cancel', first, s.debtor), 404, 'GROUP_NOT_FOUND');
  expect(await body(await s.history(s.creditor))).toMatchObject([
    { canCancel: true },
    { canCancel: true },
  ]);
  expect((await discard(s, 'cancel', first, s.creditor)).status).toBe(200);
  expect(await body(await s.history(s.owner))).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: second.id, canCancel: true })]),
  );
  expect((await discard(s, 'cancel', second, s.owner)).status).toBe(200);
});

it('shouldForbidCancellationByAnyoneOtherThanAnActivePayer', async () => {
  const s = await scenario();
  const payment = await s.pending();
  expect((await patchRole(s.owner, s.group, s.third.userId, 'ADMINISTRATOR')).status).toBe(200);
  for (const actor of [s.creditor, s.owner, s.third]) {
    expect(await body(await s.history(actor))).toMatchObject([{ canCancel: false }]);
    await rejects(await discard(s, 'cancel', payment, actor), 403, 'PERMISSION_DENIED');
  }
});

it('shouldLetRecipientOwnerAndAdministratorRejectWithoutChangingBalancesAndAuditEachTransition', async () => {
  const s = await scenario();
  expect((await patchRole(s.owner, s.group, s.third.userId, 'ADMINISTRATOR')).status).toBe(200);
  const before = await body<{ members: unknown[] }>(await s.request(s.owner, 'balances'));
  for (const actor of [s.creditor, s.owner, s.third]) {
    const payment = await s.pending();
    expect(await body(await s.history(actor))).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: payment.id, canReject: true })]),
    );
    const response = await discard(s, 'reject', payment, actor);
    expect(response.status).toBe(200);
    expect(await body(response)).toMatchObject({
      status: 'REJECTED',
      resourceVersion: 2,
      confirmedAt: null,
    });
    expect(await audit(payment.id, 'SettlementRejected')).toBe(1);
  }
  expect(await body(await s.request(s.owner, 'balances'))).toMatchObject({
    members: before.members,
  });
  const history = await body<Payment[]>(await s.history());
  expect(history).toHaveLength(3);
  for (const payment of history) {
    expect(payment).toMatchObject({ status: 'REJECTED', canReject: false });
  }
});

it('shouldForbidRejectionByPayerEvenAsOwnerAndByAnUnrelatedMember', async () => {
  const s = await scenario();
  const payment = await s.pending();
  expect((await patchRole(s.owner, s.group, s.debtor.userId, 'OWNER')).status).toBe(200);
  for (const actor of [s.debtor, s.third]) {
    expect(await body(await s.history(actor))).toMatchObject([{ canReject: false }]);
    await rejects(await discard(s, 'reject', payment, actor), 403, 'PERMISSION_DENIED');
  }
});

it('shouldBlockDiscardForReadOnlyAndArchivedGroupsAndHideGroupsFromOutsiders', async () => {
  const s = await scenario();
  const payment = await s.pending();
  const outsider = await signIn('outside.discard@example.com', 'Outsider');
  for (const [action, actor] of [
    ['cancel', s.debtor],
    ['reject', s.creditor],
  ] as const) {
    await rejects(await discard(s, action, payment, outsider), 404, 'GROUP_NOT_FOUND');
    expect((await patchRole(s.owner, s.group, actor.userId, 'READ_ONLY')).status).toBe(200);
    await rejects(await discard(s, action, payment, actor), 403, 'PERMISSION_DENIED');
    expect(await body(await s.history(actor))).toMatchObject([
      { canCancel: false, canReject: false },
    ]);
    expect((await patchRole(s.owner, s.group, actor.userId, 'MEMBER')).status).toBe(200);
  }
  expect((await s.request(s.owner, 'archive', { method: 'POST' })).status).toBe(200);
  await rejects(await discard(s, 'cancel', payment, s.debtor), 409, 'GROUP_ARCHIVED');
  await rejects(await discard(s, 'reject', payment, s.creditor), 409, 'GROUP_ARCHIVED');
  expect(await body(await s.history(s.debtor))).toMatchObject([
    { status: 'PENDING', canCancel: false, canReject: false },
  ]);
  expect(await body(await s.history(s.creditor))).toMatchObject([
    { status: 'PENDING', canCancel: false, canReject: false },
  ]);
});

it('shouldDisallowTransitionsFromEveryTerminalState', async () => {
  const s = await scenario();
  const cancelled = await s.pending();
  const rejected = await s.pending();
  const confirmed = await s.pending();
  expect((await discard(s, 'cancel', cancelled, s.debtor)).status).toBe(200);
  expect((await discard(s, 'reject', rejected, s.creditor)).status).toBe(200);
  expect((await s.confirm(confirmed.id)).status).toBe(200);
  for (const payment of [cancelled, rejected, confirmed]) {
    await rejects(
      await discard(s, 'cancel', payment, s.debtor, '2'),
      409,
      'INVALID_SETTLEMENT_STATE',
    );
    await rejects(
      await discard(s, 'reject', payment, s.creditor, '2'),
      409,
      'INVALID_SETTLEMENT_STATE',
    );
    await rejects(await s.confirm(payment.id, s.creditor, '2'), 409, 'INVALID_SETTLEMENT_STATE');
  }
});

it('shouldReplayDiscardAfterRoleChangeAndArchivalAndRejectCrossOperationKeys', async () => {
  const s = await scenario();
  const cancelled = await s.pending();
  const rejected = await s.pending();
  const cancelKey = crypto.randomUUID();
  const rejectKey = crypto.randomUUID();
  expect((await discard(s, 'cancel', cancelled, s.debtor, '1', cancelKey)).status).toBe(200);
  expect((await discard(s, 'reject', rejected, s.creditor, '1', rejectKey)).status).toBe(200);
  await rejects(
    await s.confirm(rejected.id, s.creditor, '1', rejectKey),
    409,
    'IDEMPOTENCY_CONFLICT',
  );
  await rejects(
    await s.create(s.debtor, '60', s.debtor, s.creditor, cancelKey),
    409,
    'IDEMPOTENCY_CONFLICT',
  );
  expect((await patchRole(s.owner, s.group, s.debtor.userId, 'READ_ONLY')).status).toBe(200);
  expect((await s.request(s.owner, 'archive', { method: 'POST' })).status).toBe(200);
  const cancelReplay = await discard(s, 'cancel', cancelled, s.debtor, '1', cancelKey);
  const rejectReplay = await discard(s, 'reject', rejected, s.creditor, '1', rejectKey);
  expect(cancelReplay.status).toBe(200);
  expect(rejectReplay.status).toBe(200);
  expect(await body(cancelReplay)).toMatchObject({ status: 'CANCELLED', resourceVersion: 2 });
  expect(await body(rejectReplay)).toMatchObject({ status: 'REJECTED', resourceVersion: 2 });
  expect(await audit(cancelled.id, 'SettlementCancelled')).toBe(1);
  expect(await audit(rejected.id, 'SettlementRejected')).toBe(1);
});

it('shouldRejectStaleVersionsForCancellationAndRejection', async () => {
  const s = await scenario();
  const payment = await s.pending();
  await rejects(await discard(s, 'cancel', payment, s.debtor, '2'), 409, 'STALE_VERSION');
  await rejects(await discard(s, 'reject', payment, s.creditor, '2'), 409, 'STALE_VERSION');
  expect(await body(await s.history())).toMatchObject([{ status: 'PENDING', resourceVersion: 1 }]);
});

it('shouldCommitExactlyOneOfConcurrentConfirmationCancellationAndRejection', async () => {
  const s = await scenario();
  const payment = await s.pending();
  const responses = await Promise.all([
    s.confirm(payment.id),
    discard(s, 'cancel', payment, s.debtor),
    discard(s, 'reject', payment, s.creditor),
  ]);
  expect(responses.map(({ status }) => status).sort()).toEqual([200, 409, 409]);
  const winner = responses.find(({ status }) => status === 200)!;
  const result = await body<Payment>(winner);
  expect(['CONFIRMED', 'CANCELLED', 'REJECTED']).toContain(result.status);
  expect(await body(await s.history())).toMatchObject([
    { status: result.status, resourceVersion: 2 },
  ]);
  const operations = {
    CONFIRMED: 'SettlementConfirmed',
    CANCELLED: 'SettlementCancelled',
    REJECTED: 'SettlementRejected',
  };
  for (const [status, operation] of Object.entries(operations)) {
    expect(await audit(payment.id, operation)).toBe(Number(status === result.status));
  }
});
