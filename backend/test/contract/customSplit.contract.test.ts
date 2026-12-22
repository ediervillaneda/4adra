import * as fs from 'node:fs';
import * as path from 'node:path';
import * as yaml from 'js-yaml';
import Ajv, { ValidateFunction } from 'ajv';
import { describe, it, expect } from 'vitest';
import { createApp } from '../../src/presentation/http/createApp';
import { GetCurrentUserProfileUseCase } from '../../src/application/user/GetCurrentUserProfileUseCase';
import { UpdateCurrentUserProfileUseCase } from '../../src/application/user/UpdateCurrentUserProfileUseCase';
import { UserId } from '../../src/domain/user/UserId';
import { Email } from '../../src/domain/user/Email';
import { InMemoryUserRepository } from '../support/InMemoryUserRepository';
import { inMemoryGroupUseCases } from '../support/inMemoryGroupUseCases';

function schemaValidator(schema: 'Expense' | 'ExpenseWriteRequest'): ValidateFunction {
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

const executionContext = {
  waitUntil: (): void => undefined,
  passThroughOnException: (): void => undefined,
  props: {},
};

describe('Contrato del reparto combinado contra docs/api/openapi.yaml', () => {
  it('shouldMatchTheExpenseSchemaOfOpenApiForACustomSplit', async () => {
    const now = (): Date => new Date('2026-11-12T15:00:00Z');
    const users = new InMemoryUserRepository();
    const app = createApp({
      authenticationProvider: {
        resolveSession: () =>
          Promise.resolve({
            actor: {
              userId: UserId.fromString('usr_ana'),
              email: Email.fromString('ana@example.com'),
              displayName: 'Ana',
              photoUrl: null,
            },
            renewedCredentials: [],
          }),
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
    const hotel = {
      title: 'Hotel',
      description: null,
      paidBy: 'usr_ana',
      amount: '100.00',
      currency: 'USD',
      expenseDate: '2026-11-12T00:00:00Z',
    };
    const custom = (participants: unknown[]): unknown => ({
      ...hotel,
      split: { type: 'CUSTOM', participants },
    });

    const validateWrite = schemaValidator('ExpenseWriteRequest');
    // El esquema de escritura: cada participante trae un importe fijo o un porcentaje, no ambos.
    expect(
      validateWrite(
        custom([
          { userId: 'usr_ana', amount: '40.00' },
          { userId: 'usr_juan', percentage: '100' },
        ]),
      ),
    ).toBe(true);
    expect(validateWrite(custom([{ userId: 'usr_ana', amount: '40.00', percentage: '60' }]))).toBe(
      false,
    );
    expect(validateWrite(custom([{ userId: 'usr_ana' }]))).toBe(false);

    const created = await call(
      `/api/v1/groups/${group.data.id}/expenses`,
      'POST',
      custom([{ userId: 'usr_ana', percentage: '100' }]),
    );
    expect(created.status).toBe(201);
    const body: { data: { split: { type: string } } } = await created.json();
    expect(body.data.split.type).toBe('CUSTOM');
    const validateExpense = schemaValidator('Expense');
    expect(validateExpense(body.data)).toBe(true);
  });
});
