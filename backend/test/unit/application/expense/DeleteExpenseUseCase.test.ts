import { describe, expect, it, vi } from 'vitest';
import { CreateExpenseUseCase } from '../../../../src/application/expense/CreateExpenseUseCase';
import { DeleteExpenseUseCase } from '../../../../src/application/expense/DeleteExpenseUseCase';
import { RestoreExpenseUseCase } from '../../../../src/application/expense/RestoreExpenseUseCase';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { InMemoryExpenseRepository } from '../../../support/InMemoryExpenseRepository';
import { ana } from '../../../support/inviteLinkScenario';
import { invitationScenario, juan, NOW } from '../../../support/invitationScenario';

async function setUp(): Promise<{
  remove: DeleteExpenseUseCase;
  restore: RestoreExpenseUseCase;
  expenses: InMemoryExpenseRepository;
  groups: ReturnType<typeof invitationScenario>['groups'];
}> {
  const { groups, joinAs } = invitationScenario();
  joinAs('grp_casa', 'MEMBER');
  const expenses = new InMemoryExpenseRepository();
  await new CreateExpenseUseCase(
    groups,
    expenses,
    () => 'exp_1',
    () => NOW,
  ).execute({
    actor: ana,
    groupId: 'grp_casa',
    requestId: 'req_1',
    idempotencyKey: '5b76ec1c-1d89-455f-8dfc-f93d5c4b91f2',
    input: {
      title: 'Mercado',
      paidBy: 'usr_ana',
      amount: '100',
      currency: 'COP',
      expenseDate: '2026-11-12T00:00:00Z',
      split: { type: 'EQUAL', participants: [{ userId: 'usr_ana' }] },
    },
  });
  return {
    remove: new DeleteExpenseUseCase(groups, expenses, () => NOW),
    restore: new RestoreExpenseUseCase(groups, expenses, () => NOW),
    expenses,
    groups,
  };
}

const COMMAND = {
  actor: juan,
  groupId: 'grp_casa',
  requestId: 'req_1',
  expenseId: 'exp_1',
  ifMatch: '1',
};

describe('DeleteExpenseUseCase', () => {
  it('shouldDeleteTheExpenseAndRecognizeAnAuthorizedRetry', async () => {
    const { remove } = await setUp();
    expect(await remove.execute(COMMAND)).toBe(true);
    expect(await remove.execute(COMMAND)).toBe(false);
  });

  it.each([
    [{ expenseId: ' ' }, 'EXPENSE_NOT_FOUND'],
    [{ expenseId: 'exp_2' }, 'EXPENSE_NOT_FOUND'],
    [{ ifMatch: '2' }, 'STALE_VERSION'],
    [{ ifMatch: undefined }, 'VALIDATION_ERROR'],
  ])('should reject %j with %s', async (changes, code) => {
    const { remove } = await setUp();
    await expect(remove.execute({ ...COMMAND, ...changes })).rejects.toMatchObject({ code });
  });

  it('shouldRecheckAuthorizationWhenTheWriteDoesNotChangeTheExpense', async () => {
    const { remove, expenses, groups } = await setUp();
    vi.spyOn(expenses, 'softDelete').mockImplementation(async () => {
      await groups.removeMember(GroupId.fromString(COMMAND.groupId), ana.userId, juan.userId, NOW);
      return false;
    });
    await expect(remove.execute(COMMAND)).rejects.toMatchObject({ code: 'GROUP_NOT_FOUND' });
  });
});

describe('RestoreExpenseUseCase', () => {
  it('shouldRestoreTheDeletedVersionAndRejectThatVersionAfterAnotherDeletion', async () => {
    const { remove, restore } = await setUp();
    const restoreCommand = { ...COMMAND, ifMatch: '2' };
    expect(await remove.execute(COMMAND)).toBe(true);
    expect(await restore.execute(restoreCommand)).toBe(true);
    expect(await restore.execute(restoreCommand)).toBe(false);
    expect(await remove.execute({ ...COMMAND, ifMatch: '3' })).toBe(true);
    await expect(restore.execute(restoreCommand)).rejects.toMatchObject({ code: 'STALE_VERSION' });
  });

  it.each([
    [{ expenseId: ' ' }, 'EXPENSE_NOT_FOUND'],
    [{ expenseId: 'exp_other' }, 'EXPENSE_NOT_FOUND'],
    [{ ifMatch: undefined }, 'VALIDATION_ERROR'],
  ])('should reject restore changes %j with %s', async (changes, code) => {
    const { restore } = await setUp();
    await expect(restore.execute({ ...COMMAND, ...changes })).rejects.toMatchObject({ code });
  });

  it('shouldRecheckAuthorizationBeforeRecognizingAReplay', async () => {
    const { restore, expenses, groups } = await setUp();
    vi.spyOn(expenses, 'restore').mockImplementation(async () => {
      await groups.removeMember(GroupId.fromString(COMMAND.groupId), ana.userId, juan.userId, NOW);
      return false;
    });
    await expect(restore.execute(COMMAND)).rejects.toMatchObject({ code: 'GROUP_NOT_FOUND' });
  });
});
