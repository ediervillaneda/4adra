import { Handler } from 'hono';
import { AppEnv } from '../AppEnv';
import { GetGroupBalancesUseCase } from '../../../application/balance/GetGroupBalancesUseCase';
import { GetSettlementSuggestionsUseCase } from '../../../application/balance/GetSettlementSuggestionsUseCase';
import { successEnvelope } from '../responseEnvelope';

export function createGetBalancesHandler(
  useCase: GetGroupBalancesUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/balances'> {
  return async (c) => {
    const balances = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
    });
    return c.json(successEnvelope(balances, c.get('requestId')), 200);
  };
}

export function createGetSettlementSuggestionsHandler(
  useCase: GetSettlementSuggestionsUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/settlement-suggestions'> {
  return async (c) => {
    const suggestions = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
    });
    return c.json(successEnvelope(suggestions, c.get('requestId')), 200);
  };
}
