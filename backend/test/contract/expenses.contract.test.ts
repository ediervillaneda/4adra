import * as fs from 'node:fs';
import * as path from 'node:path';
import * as yaml from 'js-yaml';
import Ajv, { ValidateFunction } from 'ajv';
import { describe, it, expect, vi } from 'vitest';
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
  'Expense' | 'Error' | 'ExpenseWriteRequest' | 'ExpenseDeleted' | 'ExpenseRestored';

function schemaValidator(schema: SchemaName): ValidateFunction {
  const openapiPath = path.resolve(__dirname, '../../../docs/api/openapi.yaml');
  const openapiDocument = yaml.load(fs.readFileSync(openapiPath, 'utf8')) as Record<
    string,
    unknown
  >;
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

describe('Contrato de gastos contra docs/api/openapi.yaml', () => {
  it('expenseResponsesShouldMatchOpenApi', async () => {
    const now = (): Date => new Date('2026-11-12T15:00:00Z');
    const users = new InMemoryUserRepository();
    let actor = actorFor('usr_ana', 'Ana');
    const writeAudit = vi.fn(() => Promise.resolve());
    const app: Hono<AppEnv> = createApp({
      authenticationProvider: {
        resolveSession: () => Promise.resolve({ actor, renewedCredentials: [] }),
      },
      auditLogWriter: { write: writeAudit },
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
      idempotencyKey: string = crypto.randomUUID(),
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
              'idempotency-key': idempotencyKey,
              ...(version === undefined ? {} : { 'if-match': version }),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          },
          {},
          executionContext,
        ),
      );
    const expectError = async (response: Response, status: number, code: string): Promise<void> => {
      expect(response.status).toBe(status);
      const errorBody: { error: { code: string } } = await response.json();
      expect(errorBody.error.code).toBe(code);
      expectValid(schemaValidator('Error'), errorBody);
    };

    const group: { data: { id: string } } = await (
      await call('/api/v1/groups', 'POST', { name: 'Casa', defaultCurrency: 'USD' })
    ).json();
    const expenses = `/api/v1/groups/${group.data.id}/expenses`;
    const hotel = {
      title: 'Hotel',
      description: null,
      paidBy: 'usr_ana',
      amount: '100.00',
      currency: 'USD',
      expenseDate: '2026-11-12T00:00:00Z',
      split: { type: 'EQUAL', participants: [{ userId: 'usr_ana' }] },
    };

    const created = await call(expenses, 'POST', hotel);
    expect(created.status).toBe(201);
    const createdBody: { data: unknown } = await created.json();
    expectValid(schemaValidator('Expense'), createdBody.data);

    const listed = await call(expenses);
    expect(listed.status).toBe(200);
    const listBody: { data: unknown[] } = await listed.json();
    expect(listBody.data).toHaveLength(1);
    expectValid(schemaValidator('Expense'), listBody.data[0]);

    const { id } = createdBody.data as { id: string };
    const detail = await call(`${expenses}/${id}`);
    expect(detail.status).toBe(200);
    const detailBody: { data: unknown } = await detail.json();
    expectValid(schemaValidator('Expense'), detailBody.data);
    const editPath = `${expenses}/${id}`;
    const revision = { ...hotel, title: 'Hotel corregido' };
    const validateWrite = schemaValidator('ExpenseWriteRequest');
    expectValid(validateWrite, revision);
    expect(
      validateWrite({
        ...revision,
        split: { type: 'SHARES', participants: [{ userId: 'usr_ana' }] },
      }),
    ).toBe(false);
    expect(
      validateWrite({
        ...revision,
        split: { type: 'CUSTOM', participants: [{ userId: 'usr_ana' }] },
      }),
    ).toBe(false);
    const editKey = crypto.randomUUID();
    const patch = (
      version: string | undefined,
      body = revision,
      key = editKey,
    ): Promise<Response> => call(editPath, 'PATCH', body, key, version);
    const edited = await patch('1');
    expect(edited.status).toBe(200);
    const editedBody: { data: unknown } = await edited.json();
    expectValid(schemaValidator('Expense'), editedBody.data);
    expect(editedBody.data).toMatchObject({ title: revision.title, resourceVersion: 2 });
    expect(await (await patch('1')).json()).toMatchObject({ data: editedBody.data });
    await expectError(await patch('1', hotel), 409, 'IDEMPOTENCY_CONFLICT');
    await expectError(await patch('1', revision, crypto.randomUUID()), 409, 'STALE_VERSION');
    await expectError(await patch(undefined), 400, 'VALIDATION_ERROR');
    await expectError(await patch('1.5'), 400, 'VALIDATION_ERROR');
    await expectError(await patch('2', revision, ''), 400, 'VALIDATION_ERROR');
    await expectError(
      await patch('2', { ...revision, paidBy: 'usr_zoe' }, crypto.randomUUID()),
      422,
      'MEMBER_NOT_ACTIVE',
    );
    await expectError(await call(`${expenses}/exp_nada`), 404, 'EXPENSE_NOT_FOUND');

    await expectError(
      await call(expenses, 'POST', { ...hotel, amount: '0' }),
      400,
      'INVALID_AMOUNT',
    );
    await expectError(
      await call(expenses, 'POST', { ...hotel, split: { type: 'EQUAL', participants: [] } }),
      400,
      'INVALID_SPLIT',
    );
    const exact = (amount: string): unknown => ({
      ...hotel,
      split: { type: 'EXACT_AMOUNT', participants: [{ userId: 'usr_ana', amount }] },
    });
    const createdExact = await call(expenses, 'POST', exact('100.00'));
    expect(createdExact.status).toBe(201);
    const exactBody: { data: unknown } = await createdExact.json();
    expectValid(schemaValidator('Expense'), exactBody.data);
    await expectError(await call(expenses, 'POST', exact('99.00')), 400, 'INVALID_SPLIT');
    const percentage = (value: string): unknown => ({
      ...hotel,
      split: { type: 'PERCENTAGE', participants: [{ userId: 'usr_ana', percentage: value }] },
    });
    const createdPercentage = await call(expenses, 'POST', percentage('100'));
    expect(createdPercentage.status).toBe(201);
    const percentageBody: { data: unknown } = await createdPercentage.json();
    expectValid(schemaValidator('Expense'), percentageBody.data);
    await expectError(await call(expenses, 'POST', percentage('90')), 400, 'INVALID_SPLIT');

    const byShares = (shares: unknown): unknown => ({
      ...hotel,
      split: { type: 'SHARES', participants: [{ userId: 'usr_ana', shares }] },
    });
    const sharesKey = crypto.randomUUID();
    const createdShares = await call(expenses, 'POST', byShares(1), sharesKey);
    expect(createdShares.status).toBe(201);
    const sharesBody: { data: unknown } = await createdShares.json();
    expectValid(schemaValidator('Expense'), sharesBody.data);
    expect(sharesBody.data).toMatchObject({
      split: { type: 'SHARES', participants: [{ userId: 'usr_ana', shares: 1, amount: '100.00' }] },
    });
    const replayedShares = await call(expenses, 'POST', byShares(1), sharesKey);
    expect(replayedShares.status).toBe(201);
    const replayedSharesBody: { data: unknown } = await replayedShares.json();
    expect(replayedSharesBody.data).toEqual(sharesBody.data);
    await expectError(
      await call(expenses, 'POST', byShares(2), sharesKey),
      409,
      'IDEMPOTENCY_CONFLICT',
    );
    for (const invalid of [undefined, '1', 1.5, 0, -1, Number.MAX_SAFE_INTEGER + 1]) {
      await expectError(await call(expenses, 'POST', byShares(invalid)), 400, 'INVALID_SPLIT');
    }

    await expectError(
      await call(expenses, 'POST', { ...hotel, title: '' }),
      400,
      'VALIDATION_ERROR',
    );
    await expectError(
      await call(expenses, 'POST', { ...hotel, currency: 'COP' }),
      422,
      'CURRENCY_MISMATCH',
    );
    await expectError(
      await call(expenses, 'POST', { ...hotel, paidBy: 'usr_zoe' }),
      422,
      'MEMBER_NOT_ACTIVE',
    );
    const key = crypto.randomUUID();
    await call(expenses, 'POST', hotel, key);
    await expectError(
      await call(expenses, 'POST', { ...hotel, amount: '5.00' }, key),
      409,
      'IDEMPOTENCY_CONFLICT',
    );

    const remove = (version?: string): Promise<Response> =>
      call(editPath, 'DELETE', undefined, undefined, version);
    await expectError(await remove(), 400, 'VALIDATION_ERROR');
    await expectError(await remove('"2"'), 400, 'VALIDATION_ERROR');
    await expectError(await remove('1'), 409, 'STALE_VERSION');
    writeAudit.mockClear();
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await remove('2');
      expect(response.status).toBe(200);
      expectValid(schemaValidator('ExpenseDeleted'), await response.json());
    }
    expect(writeAudit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ operation: 'DELETE', entityId: editPath }),
    );
    await expectError(await patch('1'), 404, 'EXPENSE_NOT_FOUND');
    await expectError(await patch('3', revision, crypto.randomUUID()), 404, 'EXPENSE_NOT_FOUND');

    const deletedList = await call(`${expenses}?status=DELETED`);
    expect(deletedList.status).toBe(200);
    const deletedBody: { data: unknown[] } = await deletedList.json();
    expect(deletedBody.data).toHaveLength(1);
    expectValid(schemaValidator('Expense'), deletedBody.data[0]);
    expect(deletedBody.data[0]).toMatchObject({ id, status: 'DELETED', resourceVersion: 3 });
    await expectError(await call(`${expenses}?status=ARCHIVED`), 400, 'VALIDATION_ERROR');

    const restore = (version?: string): Promise<Response> =>
      call(`${editPath}/restore`, 'POST', undefined, '', version);
    await expectError(await restore(), 400, 'VALIDATION_ERROR');
    await expectError(await restore('"3"'), 400, 'VALIDATION_ERROR');
    await expectError(await restore('2'), 409, 'STALE_VERSION');
    writeAudit.mockClear();
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await restore('3');
      expect(response.status).toBe(200);
      expectValid(schemaValidator('ExpenseRestored'), await response.json());
    }
    expect(writeAudit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ operation: 'POST', entityId: `${editPath}/restore` }),
    );
    expect((await remove('4')).status).toBe(200);
    await expectError(await restore('3'), 409, 'STALE_VERSION');
    await expectError(
      await call(`${expenses}/exp_nada/restore`, 'POST', undefined, '', '1'),
      404,
      'EXPENSE_NOT_FOUND',
    );

    actor = actorFor('usr_eva', 'Eva');
    await expectError(await call(expenses, 'POST', hotel), 404, 'GROUP_NOT_FOUND');
    await expectError(await call(expenses), 404, 'GROUP_NOT_FOUND');
    await expectError(await call(`${expenses}?status=DELETED`), 404, 'GROUP_NOT_FOUND');
    await expectError(await restore('5'), 404, 'GROUP_NOT_FOUND');

    actor = actorFor('usr_ana', 'Ana');
    await call(`/api/v1/groups/${group.data.id}/archive`, 'POST');
    await expectError(await call(expenses, 'POST', hotel), 409, 'GROUP_ARCHIVED');
    await expectError(await patch('2'), 409, 'GROUP_ARCHIVED');
    await expectError(await call(`${expenses}?status=DELETED`), 409, 'GROUP_ARCHIVED');
    await expectError(await restore('5'), 409, 'GROUP_ARCHIVED');
    expect((await call(`${expenses}?status=ACTIVE`)).status).toBe(200);
  });
});
