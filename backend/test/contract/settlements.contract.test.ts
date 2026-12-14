import * as fs from 'node:fs';
import * as path from 'node:path';
import * as yaml from 'js-yaml';
import Ajv from 'ajv';
import { describe, it, expect } from 'vitest';
import { createApp } from '../../src/presentation/http/createApp';
import { GetCurrentUserProfileUseCase } from '../../src/application/user/GetCurrentUserProfileUseCase';
import { UpdateCurrentUserProfileUseCase } from '../../src/application/user/UpdateCurrentUserProfileUseCase';
import { AuthenticatedActor } from '../../src/domain/auth/AuthenticatedActor';
import { UserId } from '../../src/domain/user/UserId';
import { Email } from '../../src/domain/user/Email';
import { InMemoryUserRepository } from '../support/InMemoryUserRepository';
import { inMemoryGroupUseCases } from '../support/inMemoryGroupUseCases';

type SchemaName =
  'SettlementResponse' | 'SettlementHistoryResponse' | 'SettlementSuggestionsResponse' | 'Error';

const openapi = yaml.load(
  fs.readFileSync(path.resolve(__dirname, '../../../docs/api/openapi.yaml'), 'utf8'),
) as Record<string, unknown>;
const ajv = new Ajv({ strict: false, validateFormats: false });
ajv.addSchema(openapi, 'openapi.yaml');

function expectValid(schema: SchemaName, value: unknown): void {
  const validate = ajv.getSchema(`openapi.yaml#/components/schemas/${schema}`);
  if (!validate) {
    throw new Error(`No se pudo resolver components/schemas/${schema} en openapi.yaml`);
  }
  if (!validate(value)) {
    throw new Error(`Respuesta no cumple ${schema}: ${JSON.stringify(validate.errors)}`);
  }
}

function actorFor(id: string, name: string): AuthenticatedActor {
  return {
    userId: UserId.fromString(id),
    email: Email.fromString(`${name.toLowerCase()}@example.com`),
    displayName: name,
    photoUrl: null,
  };
}

const executionContext = {
  waitUntil: (): void => undefined,
  passThroughOnException: (): void => undefined,
  props: {},
};

describe('Contrato de liquidaciones contra docs/api/openapi.yaml', () => {
  it('settlementResponsesShouldMatchOpenApi', async () => {
    const now = (): Date => new Date('2026-11-12T15:00:00Z');
    const users = new InMemoryUserRepository();
    const ana = actorFor('usr_ana', 'Ana');
    const juan = actorFor('usr_juan', 'Juan');
    let actor = ana;
    const app = createApp({
      authenticationProvider: {
        resolveSession: () => Promise.resolve({ actor, renewedCredentials: [] }),
      },
      auditLogWriter: { write: () => Promise.resolve() },
      getCurrentUserProfileUseCase: new GetCurrentUserProfileUseCase(users, now),
      updateCurrentUserProfileUseCase: new UpdateCurrentUserProfileUseCase(users, now),
      ...inMemoryGroupUseCases(now),
      authHandler: () => Promise.resolve(new Response(null, { status: 404 })),
      generateRequestId: () => crypto.randomUUID(),
    });
    const call = (
      requestPath: string,
      method = 'GET',
      body?: unknown,
      version?: string,
    ): Promise<Response> =>
      Promise.resolve(
        app.request(
          requestPath,
          {
            method,
            headers: {
              cookie: 'better-auth.session_token=valid',
              'content-type': 'application/json',
              'idempotency-key': crypto.randomUUID(),
              ...(version === undefined ? {} : { 'if-match': version }),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          },
          {},
          executionContext,
        ),
      );
    const expectBody = async <T>(
      response: Response,
      status: number,
      schema: SchemaName,
    ): Promise<T> => {
      expect(response.status).toBe(status);
      const body = await response.json();
      expectValid(schema, body);
      return body as T;
    };

    const group: { data: { id: string } } = await (
      await call('/api/v1/groups', 'POST', { name: 'Casa', defaultCurrency: 'COP' })
    ).json();
    const base = `/api/v1/groups/${group.data.id}`;
    const link: { data: { code: string } } = await (
      await call(`${base}/members/invite-link`, 'POST')
    ).json();
    actor = juan;
    expect((await call(`/api/v1/invite-links/${link.data.code}/join`, 'POST')).status).toBe(200);
    actor = ana;
    const expense = await call(`${base}/expenses`, 'POST', {
      title: 'Hotel',
      paidBy: 'usr_ana',
      amount: '100',
      currency: 'COP',
      expenseDate: '2026-11-12T00:00:00Z',
      split: { type: 'EQUAL', participants: [{ userId: 'usr_ana' }, { userId: 'usr_juan' }] },
    });
    expect(expense.status).toBe(201);

    const suggestions = await expectBody<{ data: { suggestions: unknown[] } }>(
      await call(`${base}/settlement-suggestions`),
      200,
      'SettlementSuggestionsResponse',
    );
    expect(suggestions.data.suggestions).toHaveLength(1);

    const pay = async (): Promise<string> => {
      actor = juan;
      const created = await expectBody<{ data: { id: string } }>(
        await call(`${base}/settlements`, 'POST', {
          fromUser: 'usr_juan',
          toUser: 'usr_ana',
          amount: '10',
        }),
        201,
        'SettlementResponse',
      );
      return created.data.id;
    };
    const transition = async (
      id: string,
      action: 'confirm' | 'cancel' | 'reject',
      by: AuthenticatedActor,
      status: string,
    ): Promise<void> => {
      actor = by;
      const result = await expectBody<{ data: { status: string } }>(
        await call(`${base}/settlements/${id}/${action}`, 'POST', undefined, '1'),
        200,
        'SettlementResponse',
      );
      expect(result.data.status).toBe(status);
    };
    const confirmed = await pay();
    await transition(confirmed, 'confirm', ana, 'CONFIRMED');
    await transition(await pay(), 'cancel', juan, 'CANCELLED');
    await transition(await pay(), 'reject', ana, 'REJECTED');

    actor = ana;
    const reversal = await expectBody<{ data: { reversesId: string } }>(
      await call(`${base}/settlements/${confirmed}/void`, 'POST', undefined, '2'),
      200,
      'SettlementResponse',
    );
    expect(reversal.data.reversesId).toBe(confirmed);

    const history = await expectBody<{ data: unknown[] }>(
      await call(`${base}/settlements`),
      200,
      'SettlementHistoryResponse',
    );
    expect(history.data).toHaveLength(4);

    const stale = await expectBody<{ error: { code: string } }>(
      await call(`${base}/settlements/${confirmed}/confirm`, 'POST', undefined, '1'),
      409,
      'Error',
    );
    expect(stale.error.code).toBe('STALE_VERSION');
  });
});
