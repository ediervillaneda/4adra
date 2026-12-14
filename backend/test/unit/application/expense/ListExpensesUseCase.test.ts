import { describe, it, expect } from 'vitest';
import { CreateExpenseUseCase } from '../../../../src/application/expense/CreateExpenseUseCase';
import { ListExpensesUseCase } from '../../../../src/application/expense/ListExpensesUseCase';
import { ExpenseId } from '../../../../src/domain/expense/ExpenseId';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { NOW, invitationScenario, juan } from '../../../support/invitationScenario';
import { InMemoryExpenseRepository } from '../../../support/InMemoryExpenseRepository';
import { ana } from '../../../support/inviteLinkScenario';

describe('ListExpensesUseCase', () => {
  it('shouldListTheGroupExpensesToAnyActiveMemberEvenReadOnlyInAnArchivedGroup', async () => {
    const scenario = invitationScenario();
    scenario.joinAs('grp_casa', 'READ_ONLY');
    const expenses = new InMemoryExpenseRepository();
    await new CreateExpenseUseCase(
      scenario.groups,
      expenses,
      () => 'exp_1',
      () => NOW,
    ).execute({
      actor: ana,
      groupId: 'grp_casa',
      idempotencyKey: '5b76ec1c-1d89-455f-8dfc-f93d5c4b91f2',
      requestId: 'req_1',
      input: {
        title: 'Arriendo',
        paidBy: 'usr_ana',
        amount: '1200000',
        currency: 'COP',
        expenseDate: '2026-11-01T00:00:00Z',
        split: { type: 'EQUAL', participants: [{ userId: 'usr_ana' }, { userId: 'usr_juan' }] },
      },
    });
    await scenario.groups.archive(GroupId.fromString('grp_casa'), ana.userId, NOW);
    const listExpenses = new ListExpensesUseCase(scenario.groups, expenses);

    const views = await listExpenses.execute({ actor: juan, groupId: 'grp_casa' });

    expect(views.map((view) => [view.id, view.title, view.originalAmount])).toEqual([
      ['exp_1', 'Arriendo', '1200000'],
    ]);
    await expect(listExpenses.execute({ actor: juan, groupId: 'grp_playa' })).rejects.toThrow(
      expect.objectContaining({ code: 'GROUP_NOT_FOUND' }),
    );
  });

  it('shouldListDeletedExpensesOnlyToMembersWhoCanWriteInActiveGroups', async () => {
    const scenario = invitationScenario();
    scenario.joinAs('grp_casa', 'READ_ONLY');
    const groupId = GroupId.fromString('grp_casa');
    const expenses = new InMemoryExpenseRepository();
    await new CreateExpenseUseCase(
      scenario.groups,
      expenses,
      () => 'exp_1',
      () => NOW,
    ).execute({
      actor: ana,
      groupId: 'grp_casa',
      idempotencyKey: '5b76ec1c-1d89-455f-8dfc-f93d5c4b91f2',
      requestId: 'req_1',
      input: {
        title: 'Arriendo',
        paidBy: 'usr_ana',
        amount: '1200000',
        currency: 'COP',
        expenseDate: '2026-11-01T00:00:00Z',
        split: { type: 'EQUAL', participants: [{ userId: 'usr_ana' }] },
      },
    });
    await expenses.softDelete({
      groupId,
      expenseId: ExpenseId.fromString('exp_1'),
      version: 1,
      actorId: ana.userId,
      at: NOW,
      requestId: 'req_1',
    });
    const list = new ListExpensesUseCase(scenario.groups, expenses);
    const deleted = { actor: ana, groupId: 'grp_casa', status: 'DELETED' };
    expect(await list.execute(deleted)).toMatchObject([
      { id: 'exp_1', status: 'DELETED', resourceVersion: 2 },
    ]);
    expect(await list.execute({ ...deleted, status: 'ACTIVE' })).toEqual([]);
    await expect(list.execute({ ...deleted, status: '' })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    await expect(list.execute({ ...deleted, actor: juan })).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
    await scenario.groups.archive(groupId, ana.userId, NOW);
    await expect(list.execute(deleted)).rejects.toMatchObject({ code: 'GROUP_ARCHIVED' });
  });
});
