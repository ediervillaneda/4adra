import { describe, expect, it, vi } from 'vitest';
import { CreateExpenseUseCase } from '../../../../src/application/expense/CreateExpenseUseCase';
import {
  UpdateExpenseCommand,
  UpdateExpenseUseCase,
} from '../../../../src/application/expense/UpdateExpenseUseCase';
import { UserId } from '../../../../src/domain/user/UserId';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { InMemoryExpenseRepository } from '../../../support/InMemoryExpenseRepository';
import { ana } from '../../../support/inviteLinkScenario';
import { invitationScenario, juan, NOW } from '../../../support/invitationScenario';

const KEY = '5b76ec1c-1d89-455f-8dfc-f93d5c4b91f2';
const OTHER_KEY = '5b76ec1c-1d89-455f-8dfc-f93d5c4b91f3';
const INPUT = {
  title: 'Mercado',
  paidBy: 'usr_eva',
  amount: '100',
  currency: 'COP',
  expenseDate: '2026-11-12T00:00:00Z',
  split: { type: 'EQUAL', participants: [{ userId: 'usr_eva' }, { userId: 'usr_ana' }] },
};

async function setUp(role: 'MEMBER' | 'READ_ONLY' = 'MEMBER'): Promise<{
  groups: ReturnType<typeof invitationScenario>['groups'];
  expenses: InMemoryExpenseRepository;
  update: UpdateExpenseUseCase;
  command: UpdateExpenseCommand;
}> {
  const { groups, joinAs, addMember } = invitationScenario();
  joinAs('grp_casa', role);
  addMember('grp_casa', 'usr_eva', 'Eva', 'MEMBER');
  addMember('grp_casa', 'usr_nuevo', 'Elena', 'MEMBER');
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
    idempotencyKey: KEY,
    input: INPUT,
  });
  const update = new UpdateExpenseUseCase(
    groups,
    expenses,
    () => 'rev_1',
    () => NOW,
  );
  return {
    groups,
    expenses,
    update,
    command: {
      actor: juan,
      groupId: 'grp_casa',
      requestId: 'req_1',
      expenseId: 'exp_1',
      ifMatch: '1',
      idempotencyKey: KEY,
      input: { ...INPUT, title: 'Mercado corregido' },
    },
  };
}

describe('UpdateExpenseUseCase', () => {
  it('shouldKeepFormerMembersAndReplayTheLatestExpenseForTheSameKey', async () => {
    const { groups, update, command, expenses } = await setUp();
    // Ocultar el gasto durante la remoción y reponerlo con la versión que requiere esta prueba.
    const historicalExpenses = expenses.stored.splice(0);
    await groups.removeMember(
      GroupId.fromString(command.groupId),
      ana.userId,
      UserId.fromString('usr_eva'),
      NOW,
    );
    expenses.stored.push(...historicalExpenses);
    const edited = await update.execute(command);
    expect(edited).toMatchObject({
      resourceVersion: 2,
      createdBy: 'usr_ana',
      paidBy: 'usr_eva',
      split: {
        participants: [
          { userId: 'usr_ana', amount: '50' },
          { userId: 'usr_eva', amount: '50' },
        ],
      },
    });
    const latest = await update.execute({
      ...command,
      ifMatch: '2',
      idempotencyKey: OTHER_KEY,
      input: { ...INPUT, title: 'Mercado final' },
    });
    expect(await update.execute(command)).toEqual(latest);
    await expect(update.execute({ ...command, expenseId: 'exp_2' })).rejects.toMatchObject({
      code: 'IDEMPOTENCY_CONFLICT',
    });
    await expect(update.execute({ ...command, input: INPUT })).rejects.toMatchObject({
      code: 'IDEMPOTENCY_CONFLICT',
    });
  });

  it('shouldRejectReadOnlyAndUnknownExpenses', async () => {
    const { update, command } = await setUp();
    await expect(update.execute({ ...command, expenseId: 'exp_2' })).rejects.toMatchObject({
      code: 'EXPENSE_NOT_FOUND',
    });
    await expect(update.execute({ ...command, expenseId: ' ' })).rejects.toMatchObject({
      code: 'EXPENSE_NOT_FOUND',
    });
    const readOnly = await setUp('READ_ONLY');
    await expect(readOnly.update.execute(readOnly.command)).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
  });

  it('shouldRejectMalformedVersionsAndNewInactiveMembers', async () => {
    const { update, command } = await setUp();
    for (const ifMatch of [undefined, '3.0', '"1"', '9007199254740992']) {
      await expect(update.execute({ ...command, ifMatch })).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
      });
    }
    await expect(
      update.execute({ ...command, input: { ...INPUT, paidBy: 'usr_ajeno' } }),
    ).rejects.toMatchObject({ code: 'MEMBER_NOT_ACTIVE' });
    await expect(update.execute({ ...command, ifMatch: '2' })).rejects.toMatchObject({
      code: 'STALE_VERSION',
    });
  });

  it('shouldResolveConcurrentRetriesAndRejectConcurrentChanges', async () => {
    const { update, command } = await setUp();
    const [first, retry, other] = await Promise.allSettled([
      update.execute(command),
      update.execute(command),
      update.execute({ ...command, idempotencyKey: OTHER_KEY }),
    ]);
    expect(first).toMatchObject({ status: 'fulfilled', value: { resourceVersion: 2 } });
    expect(retry).toEqual(first);
    expect(other).toMatchObject({ status: 'rejected', reason: { code: 'STALE_VERSION' } });
  });

  it('shouldRejectAMemberRemovedWhileTheEditWasBeingSaved', async () => {
    const { update, groups, command, expenses } = await setUp();
    const input = {
      ...INPUT,
      paidBy: 'usr_juan',
      split: {
        type: 'EQUAL',
        participants: [{ userId: 'usr_nuevo' }],
      },
    };
    const added = UserId.fromString('usr_nuevo');
    const groupId = GroupId.fromString(command.groupId);
    vi.spyOn(expenses, 'revise').mockImplementation(async () => {
      await groups.removeMember(groupId, ana.userId, added, NOW);
      return false;
    });
    await expect(update.execute({ ...command, input })).rejects.toMatchObject({
      code: 'MEMBER_NOT_ACTIVE',
    });
  });

  it('shouldReturnNotFoundIfTheExpenseDisappearsDuringTheWrite', async () => {
    const { update, command, expenses } = await setUp();
    vi.spyOn(expenses, 'revise').mockImplementation(() => {
      expenses.stored.length = 0;
      return Promise.resolve(false);
    });
    await expect(update.execute(command)).rejects.toMatchObject({ code: 'EXPENSE_NOT_FOUND' });
  });
});
