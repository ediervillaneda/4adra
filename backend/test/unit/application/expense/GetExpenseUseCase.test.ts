import { describe, it, expect } from 'vitest';
import { CreateExpenseUseCase } from '../../../../src/application/expense/CreateExpenseUseCase';
import { GetExpenseUseCase } from '../../../../src/application/expense/GetExpenseUseCase';
import { NOW, invitationScenario, juan } from '../../../support/invitationScenario';
import { InMemoryExpenseRepository } from '../../../support/InMemoryExpenseRepository';

async function setUp(): Promise<GetExpenseUseCase> {
  const scenario = invitationScenario();
  scenario.joinAs('grp_casa', 'MEMBER');
  const expenses = new InMemoryExpenseRepository();
  await new CreateExpenseUseCase(
    scenario.groups,
    expenses,
    () => 'exp_1',
    () => NOW,
  ).execute({
    actor: juan,
    groupId: 'grp_casa',
    idempotencyKey: '5b76ec1c-1d89-455f-8dfc-f93d5c4b91f2',
    requestId: 'req_1',
    input: {
      title: 'Mercado',
      paidBy: 'usr_juan',
      amount: '101',
      currency: 'COP',
      expenseDate: '2026-11-12T00:00:00Z',
      split: { type: 'EQUAL', participants: [{ userId: 'usr_juan' }, { userId: 'usr_ana' }] },
    },
  });
  scenario.joinAs('grp_casa', 'READ_ONLY');
  return new GetExpenseUseCase(scenario.groups, expenses);
}

describe('GetExpenseUseCase', () => {
  it('shouldReturnTheExpenseWithEveryShareToAReadOnlyMember', async () => {
    const getExpense = await setUp();

    const view = await getExpense.execute({
      actor: juan,
      groupId: 'grp_casa',
      expenseId: 'exp_1',
    });

    expect(view).toMatchObject({ id: 'exp_1', title: 'Mercado', originalAmount: '101' });
    expect(view.split.participants).toEqual([
      { userId: 'usr_ana', amount: '51' },
      { userId: 'usr_juan', amount: '50' },
    ]);
  });

  it('shouldRejectAnExpenseThatIsNotInTheGroup', async () => {
    const getExpense = await setUp();

    await expect(
      getExpense.execute({ actor: juan, groupId: 'grp_casa', expenseId: 'exp_otro' }),
    ).rejects.toMatchObject({ code: 'EXPENSE_NOT_FOUND' });
  });

  it('shouldRejectSomeoneWhoIsNotAMemberAsGroupNotFound', async () => {
    const getExpense = await setUp();

    await expect(
      getExpense.execute({ actor: juan, groupId: 'grp_playa', expenseId: 'exp_1' }),
    ).rejects.toMatchObject({ code: 'GROUP_NOT_FOUND' });
  });

  it('shouldTreatABlankExpenseIdAsNotFound', async () => {
    const getExpense = await setUp();

    await expect(
      getExpense.execute({ actor: juan, groupId: 'grp_casa', expenseId: ' ' }),
    ).rejects.toMatchObject({ code: 'EXPENSE_NOT_FOUND' });
  });
});
