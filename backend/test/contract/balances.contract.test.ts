import { settlementScenario } from '../support/settlementScenario';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as yaml from 'js-yaml';
import Ajv, { ValidateFunction } from 'ajv';
import { describe, it, expect } from 'vitest';
import { Hono } from 'hono';
import { createApp } from '../../src/presentation/http/createApp';
import { AppEnv } from '../../src/presentation/http/AppEnv';
import { GetCurrentUserProfileUseCase } from '../../src/application/user/GetCurrentUserProfileUseCase';
import { UpdateCurrentUserProfileUseCase } from '../../src/application/user/UpdateCurrentUserProfileUseCase';
import { AuthenticatedActor } from '../../src/domain/auth/AuthenticatedActor';
import { UserId } from '../../src/domain/user/UserId';
import { Email } from '../../src/domain/user/Email';
import { InMemoryUserRepository } from '../support/InMemoryUserRepository';
import { inMemoryGroupUseCases } from '../support/inMemoryGroupUseCases';

type SchemaName =
  | 'Balances'
  | 'SettlementSuggestionsResponse'
  | 'NewSettlement'
  | 'SettlementResponse'
  | 'SettlementHistoryResponse'
  | 'Error';

function readOpenApi(): { paths: Record<string, { post?: { parameters?: unknown[] } }> } {
  const openapiPath = path.resolve(__dirname, '../../../docs/api/openapi.yaml');
  return yaml.load(fs.readFileSync(openapiPath, 'utf8')) as ReturnType<typeof readOpenApi>;
}

function schemaValidator(schema: SchemaName): ValidateFunction {
  const openapiDocument = readOpenApi();
  const ajv = new Ajv({ strict: false });
  ajv.addSchema(openapiDocument, 'openapi.yaml');
  const validate = ajv.getSchema(`openapi.yaml#/components/schemas/${schema}`);
  if (!validate) {
    throw new Error(`No se pudo resolver components/schemas/${schema} en openapi.yaml`);
  }
  return validate;
}

function expectValid(validate: ValidateFunction, value: unknown): void {
  if (!validate(value)) {
    throw new Error(`Respuesta no cumple el esquema: ${JSON.stringify(validate.errors)}`);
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

describe('Contrato de balances contra docs/api/openapi.yaml', () => {
  it('shouldMatchTheBalancesSchema', async () => {
    const now = (): Date => new Date('2026-11-12T15:00:00Z');
    const users = new InMemoryUserRepository();
    const actor = actorFor('usr_ana', 'Ana');
    const app: Hono<AppEnv> = createApp({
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
    const call = (requestPath: string, method = 'GET', body?: unknown): Promise<Response> =>
      Promise.resolve(
        app.request(
          requestPath,
          {
            method,
            headers: {
              cookie: 'better-auth.session_token=valid',
              'content-type': 'application/json',
              'idempotency-key': crypto.randomUUID(),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          },
          {},
          executionContext,
        ),
      );

    const group: { data: { id: string } } = await (
      await call('/api/v1/groups', 'POST', { name: 'Casa', defaultCurrency: 'USD' })
    ).json();
    await call(`/api/v1/groups/${group.data.id}/expenses`, 'POST', {
      title: 'Hotel',
      paidBy: 'usr_ana',
      amount: '100.00',
      currency: 'USD',
      expenseDate: '2026-11-12T00:00:00Z',
      split: { type: 'EQUAL', participants: [{ userId: 'usr_ana' }] },
    });

    const response = await call(`/api/v1/groups/${group.data.id}/balances`);

    expect(response.status).toBe(200);
    const body: { data: unknown } = await response.json();
    expectValid(schemaValidator('Balances'), body.data);
    expect(body.data).toMatchObject({
      isDirty: false,
      totalExpenses: '100.00',
      members: [
        {
          userId: 'usr_ana',
          paid: '100.00',
          consumed: '100.00',
          sent: '0.00',
          received: '0.00',
          balance: '0.00',
        },
      ],
    });

    const suggestions = await call(
      `/api/v1/groups/${group.data.id}/settlement-suggestions?profileId=other&includeZeroBalances=true`,
    );
    expect(suggestions.status).toBe(200);
    const suggestionsBody: unknown = await suggestions.json();
    expectValid(schemaValidator('SettlementSuggestionsResponse'), suggestionsBody);
    expect(suggestionsBody).toMatchObject({
      data: {
        groupId: group.data.id,
        currency: 'USD',
        calculationProfile: { id: 'default', version: 1 },
        strategy: 'MINIMUM_TRANSACTIONS',
        basedOnCalculatedAt: now().toISOString(),
        suggestions: [],
      },
    });

    const missing = await call('/api/v1/groups/grp_ajeno/balances');
    expect(missing.status).toBe(404);
    expectValid(schemaValidator('Error'), await missing.json());
  });
});

it('shouldMatchSettlementRequestsHistoryConfirmationsAndErrorsAgainstOpenApi', async () => {
  const scenario = await settlementScenario();
  const app = createApp({
    ...inMemoryGroupUseCases(scenario.now),
    listSettlementsUseCase: scenario.listSettlementsUseCase,
    createSettlementUseCase: scenario.createSettlementUseCase,
    confirmSettlementUseCase: scenario.confirmSettlementUseCase,
    cancelSettlementUseCase: scenario.cancelSettlementUseCase,
    rejectSettlementUseCase: scenario.rejectSettlementUseCase,
    authenticationProvider: {
      resolveSession: (request) =>
        Promise.resolve({
          actor: request.toString().includes('debtor') ? scenario.command.actor : scenario.owner,
          renewedCredentials: [],
        }),
    },
    auditLogWriter: { write: () => Promise.resolve() },
    getCurrentUserProfileUseCase: new GetCurrentUserProfileUseCase(scenario.users, scenario.now),
    updateCurrentUserProfileUseCase: new UpdateCurrentUserProfileUseCase(
      scenario.users,
      scenario.now,
    ),
    authHandler: () => Promise.resolve(new Response(null, { status: 404 })),
    generateRequestId: () => 'req_settlement',
  });
  const url = `/api/v1/groups/${scenario.groupId}/settlements`;
  const call = (
    path: string,
    method: string,
    actor: string,
    body?: unknown,
  ): Response | Promise<Response> =>
    app.request(
      path,
      {
        method,
        headers: {
          cookie: `better-auth.session_token=${actor}`,
          'content-type': 'application/json',
          'if-match': '1',
          'idempotency-key': crypto.randomUUID(),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      {},
      executionContext,
    );

  const validateRequest = schemaValidator('NewSettlement');
  expectValid(validateRequest, scenario.paymentInput);
  expect(validateRequest({ ...scenario.paymentInput, method: 'CASH' })).toBe(false);
  expect(validateRequest({ ...scenario.paymentInput, currency: 'USD' })).toBe(false);

  const creation = await call(url, 'POST', 'debtor', scenario.paymentInput);
  expect(creation.status).toBe(201);
  const created: { data: { id: string } } = await creation.json();
  expectValid(schemaValidator('SettlementResponse'), created);
  expect(created.data).toMatchObject({
    currency: 'COP',
    status: 'PENDING',
    canConfirm: false,
    note: null,
  });
  const history = await call(url, 'GET', 'owner');
  expect(history.status).toBe(200);
  const listed: unknown = await history.json();
  expectValid(schemaValidator('SettlementHistoryResponse'), listed);
  expect(listed).toMatchObject({ data: [{ status: 'PENDING', canConfirm: true }] });
  const confirmed = await call(`${url}/${created.data.id}/confirm`, 'POST', 'owner');
  expect(confirmed.status).toBe(200);
  const result: unknown = await confirmed.json();
  expectValid(schemaValidator('SettlementResponse'), result);
  expect(result).toMatchObject({
    data: { status: 'CONFIRMED', resourceVersion: 2, canConfirm: false },
  });
  const excessive = await call(url, 'POST', 'debtor', scenario.paymentInput);
  expect(excessive.status).toBe(409);
  expectValid(schemaValidator('Error'), await excessive.json());
  const { paths } = readOpenApi();
  for (const [action, actor, status] of [
    ['cancel', 'debtor', 'CANCELLED'],
    ['reject', 'owner', 'REJECTED'],
  ] as const) {
    const operation = paths[`/groups/{groupId}/settlements/{settlementId}/${action}`]?.post;
    expect(operation?.parameters).toContainEqual({ $ref: '#/components/parameters/IfMatch' });
    expect(operation?.parameters).toContainEqual({
      $ref: '#/components/parameters/IdempotencyKey',
    });
    expect(operation).not.toHaveProperty('requestBody');

    const creation = await call(url, 'POST', 'debtor', { ...scenario.paymentInput, amount: '20' });
    expect(creation.status).toBe(201);
    const { data }: { data: { id: string; canCancel: boolean; canReject: boolean } } =
      await creation.json();
    expect(data).toMatchObject({ canCancel: true, canReject: false });
    const actionUrl = `${url}/${data.id}/${action}`;
    const response = await call(actionUrl, 'POST', actor);
    expect(response.status).toBe(200);
    const discarded: unknown = await response.json();
    expectValid(schemaValidator('SettlementResponse'), discarded);
    expect(discarded).toMatchObject({
      data: {
        status,
        resourceVersion: 2,
        canConfirm: false,
        canCancel: false,
        canReject: false,
        confirmedAt: null,
      },
    });
    const stale = await call(actionUrl, 'POST', actor);
    expect(stale.status).toBe(409);
    expectValid(schemaValidator('Error'), await stale.json());
  }
});
