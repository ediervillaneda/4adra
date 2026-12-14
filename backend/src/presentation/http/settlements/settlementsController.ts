import { Context, Handler } from 'hono';
import { CancelSettlementUseCase } from '../../../application/settlement/CancelSettlementUseCase';
import { ConfirmSettlementUseCase } from '../../../application/settlement/ConfirmSettlementUseCase';
import { CreateSettlementUseCase } from '../../../application/settlement/CreateSettlementUseCase';
import { ListSettlementsUseCase } from '../../../application/settlement/ListSettlementsUseCase';
import { RejectSettlementUseCase } from '../../../application/settlement/RejectSettlementUseCase';
import { SettlementWriteCommand } from '../../../application/settlement/SettlementWrites';
import { VoidSettlementUseCase } from '../../../application/settlement/VoidSettlementUseCase';
import { AppEnv } from '../AppEnv';
import { readJsonBody } from '../readJsonBody';
import { successEnvelope } from '../responseEnvelope';

type SettlementPath = '/v1/groups/:groupId/settlements';
type TransitionPath =
  `/v1/groups/:groupId/settlements/:settlementId/${'confirm' | 'cancel' | 'reject' | 'void'}`;

function writeCommand(c: Context<AppEnv, SettlementPath | TransitionPath>): SettlementWriteCommand {
  return {
    actor: c.get('actor'),
    groupId: c.req.param('groupId'),
    requestId: c.get('requestId'),
    idempotencyKey: c.req.header('idempotency-key'),
  };
}

export function createPostSettlementHandler(
  useCase: CreateSettlementUseCase,
): Handler<AppEnv, SettlementPath> {
  return async (c) => {
    const payment = await useCase.execute({ ...writeCommand(c), input: await readJsonBody(c) });
    c.set('mutationAudited', true); // La auditoría de la liquidación ya se escribió en el batch.
    return c.json(successEnvelope(payment, c.get('requestId')), 201);
  };
}

export function createGetSettlementsHandler(
  useCase: ListSettlementsUseCase,
): Handler<AppEnv, SettlementPath> {
  return async (c) => {
    const payments = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
    });
    return c.json(successEnvelope(payments, c.get('requestId')), 200);
  };
}

export function createPostSettlementTransitionHandler(
  useCase:
    | ConfirmSettlementUseCase
    | CancelSettlementUseCase
    | RejectSettlementUseCase
    | VoidSettlementUseCase,
): Handler<AppEnv, TransitionPath> {
  return async (c) => {
    const payment = await useCase.execute({
      ...writeCommand(c),
      settlementId: c.req.param('settlementId'),
      ifMatch: c.req.header('if-match'),
    });
    c.set('mutationAudited', true);
    return c.json(successEnvelope(payment, c.get('requestId')), 200);
  };
}
