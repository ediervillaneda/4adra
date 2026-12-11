import { describe, expect, it, Mock, vi } from 'vitest';
import { GetCurrentUserProfileUseCase } from '../../../../src/application/user/GetCurrentUserProfileUseCase';
import { UpdateCurrentUserProfileUseCase } from '../../../../src/application/user/UpdateCurrentUserProfileUseCase';
import { UnauthenticatedException } from '../../../../src/domain/auth/errors';
import { SessionCredential } from '../../../../src/domain/auth/SessionCredential';
import { Email } from '../../../../src/domain/user/Email';
import { UserId } from '../../../../src/domain/user/UserId';
import { createApp } from '../../../../src/presentation/http/createApp';
import { RateLimiters } from '../../../../src/presentation/http/middleware/rateLimit';
import { inMemoryGroupUseCases } from '../../../support/inMemoryGroupUseCases';
import { settlementScenario } from '../../../support/settlementScenario';
import { executionContextFake } from './executionContextFake';

type Send = (path: string, method?: string, cookie?: string) => Promise<Response>;

async function build(
  allowed: boolean,
): Promise<{ send: Send; limits: Record<keyof RateLimiters, Mock>; authHandler: Mock }> {
  const s = await settlementScenario();
  const answer = (): Promise<{ success: boolean }> => Promise.resolve({ success: allowed });
  const limits = { anonymous: vi.fn(answer), reads: vi.fn(answer), mutations: vi.fn(answer) };
  const rateLimiters = {
    anonymous: { limit: limits.anonymous },
    reads: { limit: limits.reads },
    mutations: { limit: limits.mutations },
  };
  const authHandler = vi.fn(() => Promise.resolve(new Response('auth')));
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
      resolveSession: (credential: SessionCredential) =>
        credential.toString() === 'ok'
          ? Promise.resolve({
              actor: {
                userId: UserId.fromString('usr_ana'),
                email: Email.fromString('ana@example.com'),
                displayName: 'Ana',
                photoUrl: null,
              },
              renewedCredentials: [],
            })
          : Promise.reject(new UnauthenticatedException('sesión inválida.')),
    },
    auditLogWriter: { write: () => Promise.resolve() },
    authHandler,
    generateRequestId: () => 'req_1',
    rateLimiters,
  });
  const send: Send = async (path, method = 'GET', cookie = 'ok') =>
    app.request(
      path,
      { method, headers: { cookie, 'cf-connecting-ip': '203.0.113.7' } },
      {},
      executionContextFake(),
    );
  return { send, limits, authHandler };
}

describe('límite de solicitudes', () => {
  it.each([
    ['GET', 'reads'],
    ['POST', 'mutations'],
  ] as const)('shouldLimitAuthenticated%sByUser', async (method, kind) => {
    const { send, limits } = await build(false);

    const response = await send('/api/v1/groups', method);

    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('60');
    expect(await response.json()).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    expect(limits[kind]).toHaveBeenCalledWith({ key: 'usr_ana' });
  });

  it('shouldLimitUnauthenticatedRequestsByIp', async () => {
    const { send, limits } = await build(false);

    const response = await send('/api/v1/groups', 'GET', 'mala');

    expect(response.status).toBe(429);
    expect(limits.anonymous).toHaveBeenCalledWith({ key: '203.0.113.7' });
  });

  it('shouldKeepAnswering401WhileUnderTheLimit', async () => {
    const { send } = await build(true);

    expect((await send('/api/v1/groups', 'GET', 'mala')).status).toBe(401);
  });

  it('shouldLimitSignInRoutesByIpBeforeReachingBetterAuth', async () => {
    const { send, authHandler } = await build(false);

    expect((await send('/api/auth/sign-in/social', 'POST')).status).toBe(429);
    expect(authHandler).not.toHaveBeenCalled();
  });

  it('shouldCountSessionChecksAsReadsSoThePwaIsNotBlocked', async () => {
    const { send, limits } = await build(true);

    expect((await send('/api/auth/get-session')).status).toBe(200);
    expect(limits.reads).toHaveBeenCalledWith({ key: '203.0.113.7' });
    expect(limits.anonymous).not.toHaveBeenCalled();
  });
});
