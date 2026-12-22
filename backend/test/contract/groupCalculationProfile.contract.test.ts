import * as fs from 'node:fs';
import * as path from 'node:path';
import * as yaml from 'js-yaml';
import Ajv from 'ajv';
import { describe, it, expect } from 'vitest';
import { createApp } from '../../src/presentation/http/createApp';
import { GetCurrentUserProfileUseCase } from '../../src/application/user/GetCurrentUserProfileUseCase';
import { UpdateCurrentUserProfileUseCase } from '../../src/application/user/UpdateCurrentUserProfileUseCase';
import { UserId } from '../../src/domain/user/UserId';
import { Email } from '../../src/domain/user/Email';
import { InMemoryUserRepository } from '../support/InMemoryUserRepository';
import { inMemoryGroupUseCases } from '../support/inMemoryGroupUseCases';

const openapiDocument = yaml.load(
  fs.readFileSync(path.resolve(__dirname, '../../../docs/api/openapi.yaml'), 'utf8'),
) as {
  components: { schemas: { CalculationProfile: { properties: Record<string, unknown> } } };
};

const executionContext = {
  waitUntil: (): void => undefined,
  passThroughOnException: (): void => undefined,
  props: {},
};

describe('Contrato del perfil de cálculo del grupo contra docs/api/openapi.yaml', () => {
  it('shouldMatchTheCalculationProfileSchemaOfOpenApi', async () => {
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
    const created: { data: { id: string } } = await (
      await call('/api/v1/groups', 'POST', { name: 'Casa', defaultCurrency: 'COP' })
    ).json();

    const response = await call(`/api/v1/groups/${created.data.id}/calculation-profile`);

    expect(response.status).toBe(200);
    const body: { data: Record<string, unknown> } = await response.json();
    const ajv = new Ajv({ strict: false });
    ajv.addSchema(openapiDocument, 'openapi.yaml');
    const validate = ajv.getSchema('openapi.yaml#/components/schemas/CalculationProfile');
    expect(validate?.(body.data)).toBe(true);
    // El esquema no declara `required`: se comprueba que no falte ni sobre ningún campo.
    expect(Object.keys(body.data).sort((left, right) => (left < right ? -1 : 1))).toEqual(
      Object.keys(openapiDocument.components.schemas.CalculationProfile.properties).sort(
        (left, right) => (left < right ? -1 : 1),
      ),
    );
  });
});
