import { GetSettlementSuggestionsUseCase } from '../../../../src/application/balance/GetSettlementSuggestionsUseCase';
import { MinimumTransactionsStrategy } from '../../../../src/domain/settlement/MinimumTransactionsStrategy';
import { ClassicBalanceStrategy } from '../../../../src/domain/balance/ClassicBalanceStrategy';
import { describe, it, expect } from 'vitest';
import {
  balanceRevision,
  GetGroupBalancesUseCase,
} from '../../../../src/application/balance/GetGroupBalancesUseCase';
import { CreateExpenseUseCase } from '../../../../src/application/expense/CreateExpenseUseCase';
import { GroupId } from '../../../../src/domain/group/GroupId';
import { Settlement } from '../../../../src/domain/settlement/Settlement';
import { UserId } from '../../../../src/domain/user/UserId';
import { NOW, invitationScenario, juan } from '../../../support/invitationScenario';
import { InMemoryExpenseRepository } from '../../../support/InMemoryExpenseRepository';

function setUp(): {
  getBalances: GetGroupBalancesUseCase;
  expenses: InMemoryExpenseRepository;
  scenario: ReturnType<typeof invitationScenario>;
} {
  const scenario = invitationScenario();
  const expenses = new InMemoryExpenseRepository();
  const getBalances = new GetGroupBalancesUseCase(
    scenario.groups,
    expenses,
    new ClassicBalanceStrategy(),
    () => NOW,
    { list: (): Promise<Settlement[]> => Promise.resolve([]) },
  );
  return { getBalances, expenses, scenario };
}

describe('GetGroupBalancesUseCase', () => {
  it('shouldReturnBalancesToAReadOnlyMemberOfAnArchivedGroup', async () => {
    const { getBalances, expenses, scenario } = setUp();
    scenario.joinAs('grp_casa', 'MEMBER');
    await new CreateExpenseUseCase(
      scenario.groups,
      expenses,
      () => 'exp_1',
      () => NOW,
    ).execute({
      actor: juan,
      groupId: 'grp_casa',
      requestId: 'req_1',
      idempotencyKey: '5b76ec1c-1d89-455f-8dfc-f93d5c4b91f2',
      input: {
        title: 'Mercado',
        paidBy: 'usr_juan',
        amount: '100',
        currency: 'COP',
        expenseDate: '2026-11-12T00:00:00Z',
        split: { type: 'EQUAL', participants: [{ userId: 'usr_juan' }, { userId: 'usr_ana' }] },
      },
    });
    scenario.joinAs('grp_casa', 'READ_ONLY');
    await scenario.groups.archive(
      GroupId.fromString('grp_casa'),
      UserId.fromString('usr_ana'),
      NOW,
    );

    const view = await getBalances.execute({ actor: juan, groupId: 'grp_casa' });

    expect(view).toEqual({
      groupId: 'grp_casa',
      currency: 'COP',
      calculatedAt: NOW.toISOString(),
      isDirty: false,
      totalExpenses: '100',
      members: [
        { userId: 'usr_ana', paid: '0', consumed: '50', sent: '0', received: '0', balance: '-50' },
        {
          userId: 'usr_juan',
          paid: '100',
          consumed: '50',
          sent: '0',
          received: '0',
          balance: '50',
        },
      ],
    });

    const suggestions = await new GetSettlementSuggestionsUseCase(
      getBalances,
      new MinimumTransactionsStrategy(),
    ).execute({ actor: juan, groupId: 'grp_casa' });
    expect(suggestions).toEqual({
      groupId: 'grp_casa',
      currency: 'COP',
      calculationProfile: { id: 'default', version: 1 },
      strategy: 'MINIMUM_TRANSACTIONS',
      basedOnCalculatedAt: NOW.toISOString(),
      suggestions: [{ fromUser: 'usr_ana', toUser: 'usr_juan', amount: '50' }],
    });
  });

  it('shouldRejectSomeoneWhoIsNotAMemberAsGroupNotFound', async () => {
    const { getBalances } = setUp();

    await expect(getBalances.execute({ actor: juan, groupId: 'grp_casa' })).rejects.toMatchObject({
      code: 'GROUP_NOT_FOUND',
    });
  });
});

describe('balanceRevision', () => {
  it('shouldOrderExpensesAndConfirmedSettlementsByIdAndIgnoreTheRest', () => {
    const expense = (id: string, version: number): unknown => ({
      id: { toString: (): string => id },
      version,
    });
    const settlement = (id: string, status: string): unknown => ({ id, status });
    const snapshot = {
      expenses: [expense('exp_b', 2), expense('exp_c', 1), expense('exp_a', 3)],
      settlements: [
        settlement('set_b', 'CONFIRMED'),
        settlement('set_x', 'PENDING'),
        settlement('set_a', 'CONFIRMED'),
      ],
    } as unknown as Parameters<typeof balanceRevision>[0];

    expect(balanceRevision(snapshot)).toEqual({
      expenses: [
        ['exp_a', 3],
        ['exp_b', 2],
        ['exp_c', 1],
      ],
      confirmedSettlements: ['set_a', 'set_b'],
    });
  });
});
