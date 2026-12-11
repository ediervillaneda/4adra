import { expect, it, vi } from 'vitest';
import { GetCurrentUserProfileUseCase } from '../../../src/application/user/GetCurrentUserProfileUseCase';
import { UpdateCurrentUserProfileUseCase } from '../../../src/application/user/UpdateCurrentUserProfileUseCase';
import { createApp } from '../../../src/presentation/http/createApp';
import { inMemoryGroupUseCases } from '../../support/inMemoryGroupUseCases';
import { settlementScenario } from '../../support/settlementScenario';

it('shouldReturnSettlementEnvelopesAndLeaveAuditingToTheAtomicWrite', async () => {
  const s = await settlementScenario();
  const audit = vi.fn(() => Promise.resolve());
  const app = createApp({
    ...inMemoryGroupUseCases(s.now),
    createSettlementUseCase: s.createSettlementUseCase,
    listSettlementsUseCase: s.listSettlementsUseCase,
    confirmSettlementUseCase: s.confirmSettlementUseCase,
    cancelSettlementUseCase: s.cancelSettlementUseCase,
    rejectSettlementUseCase: s.rejectSettlementUseCase,
    getCurrentUserProfileUseCase: new GetCurrentUserProfileUseCase(s.users, s.now),
    updateCurrentUserProfileUseCase: new UpdateCurrentUserProfileUseCase(s.users, s.now),
    authenticationProvider: {
      resolveSession: (credential) =>
        Promise.resolve({
          actor: credential.toString() === 'debtor' ? s.command.actor : s.owner,
          renewedCredentials: [],
        }),
    },
    auditLogWriter: { write: audit },
    authHandler: () => Promise.resolve(new Response(null, { status: 404 })),
    generateRequestId: () => 'req_1',
  });
  const url = `/api/v1/groups/${s.groupId}/settlements`;
  const created = await app.request(url, {
    method: 'POST',
    headers: {
      cookie: 'debtor',
      'idempotency-key': s.command.idempotencyKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify(s.paymentInput),
  });
  expect(created.status).toBe(201);
  const pending: { data: { id: string } } = await created.json();
  expect(pending).toMatchObject({ data: { status: 'PENDING' }, meta: { requestId: 'req_1' } });
  const list = await app.request(url, { headers: { cookie: 'owner' } });
  expect(await list.json()).toMatchObject({ data: [{ canConfirm: true }] });
  const confirmed = await app.request(`${url}/${pending.data.id}/confirm`, {
    method: 'POST',
    headers: { cookie: 'owner', 'idempotency-key': s.confirmation.idempotencyKey, 'if-match': '1' },
  });
  expect(confirmed.status).toBe(200);
  expect(await confirmed.json()).toMatchObject({ data: { status: 'CONFIRMED' } });
  expect(audit).not.toHaveBeenCalled();
});
