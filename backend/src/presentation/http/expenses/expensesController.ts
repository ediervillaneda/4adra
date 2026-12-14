import { Handler } from 'hono';
import { AppEnv } from '../AppEnv';
import { CreateExpenseUseCase } from '../../../application/expense/CreateExpenseUseCase';
import { GetExpenseUseCase } from '../../../application/expense/GetExpenseUseCase';
import { ListExpensesUseCase } from '../../../application/expense/ListExpensesUseCase';
import { DeleteExpenseUseCase } from '../../../application/expense/DeleteExpenseUseCase';
import { RestoreExpenseUseCase } from '../../../application/expense/RestoreExpenseUseCase';
import { UpdateExpenseUseCase } from '../../../application/expense/UpdateExpenseUseCase';
import { readJsonBody } from '../readJsonBody';
import { successEnvelope } from '../responseEnvelope';

/** POST /groups/{groupId}/expenses: 201 también al repetir la Idempotency-Key (mismo gasto). */
export function createPostExpenseHandler(
  useCase: CreateExpenseUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/expenses'> {
  return async (c) => {
    const expense = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
      idempotencyKey: c.req.header('idempotency-key'),
      input: await readJsonBody(c),
      requestId: c.get('requestId'),
    });
    c.set('mutationAudited', true);
    return c.json(successEnvelope(expense, c.get('requestId')), 201);
  };
}

export function createGetExpensesHandler(
  useCase: ListExpensesUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/expenses'> {
  return async (c) => {
    const expenses = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
      status: c.req.query('status'),
    });
    return c.json(successEnvelope(expenses, c.get('requestId')), 200);
  };
}

export function createGetExpenseHandler(
  useCase: GetExpenseUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/expenses/:expenseId'> {
  return async (c) => {
    const expense = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
      expenseId: c.req.param('expenseId'),
    });
    return c.json(successEnvelope(expense, c.get('requestId')), 200);
  };
}

export function createPatchExpenseHandler(
  useCase: UpdateExpenseUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/expenses/:expenseId'> {
  return async (c) => {
    const expense = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
      expenseId: c.req.param('expenseId'),
      idempotencyKey: c.req.header('idempotency-key'),
      ifMatch: c.req.header('if-match'),
      input: await readJsonBody(c),
      requestId: c.get('requestId'),
    });
    c.set('mutationAudited', true);
    return c.json(successEnvelope(expense, c.get('requestId')), 200);
  };
}

export function createDeleteExpenseHandler(
  useCase: DeleteExpenseUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/expenses/:expenseId'> {
  return async (c) => {
    await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
      expenseId: c.req.param('expenseId'),
      ifMatch: c.req.header('if-match'),
      requestId: c.get('requestId'),
    });
    // La auditoría va en el mismo batch que el cambio; sin cambio no hay nada que anotar.
    c.set('mutationAudited', true);
    return c.json(successEnvelope({ deleted: true }, c.get('requestId')), 200);
  };
}

export function createRestoreExpenseHandler(
  useCase: RestoreExpenseUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/expenses/:expenseId/restore'> {
  return async (c) => {
    await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
      expenseId: c.req.param('expenseId'),
      ifMatch: c.req.header('if-match'),
      requestId: c.get('requestId'),
    });
    // La auditoría va en el mismo batch que el cambio; sin cambio no hay nada que anotar.
    c.set('mutationAudited', true);
    return c.json(successEnvelope({ restored: true }, c.get('requestId')), 200);
  };
}
