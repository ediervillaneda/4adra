import { describe, it, expect, vi } from 'vitest';
import { CreateExpenseUseCase } from '../../../../src/application/expense/CreateExpenseUseCase';
import { NOW, invitationScenario, juan } from '../../../support/invitationScenario';
import { InMemoryExpenseRepository } from '../../../support/InMemoryExpenseRepository';
import { ana } from '../../../support/inviteLinkScenario';
import { GetGroupBalancesUseCase } from '../../../../src/application/balance/GetGroupBalancesUseCase';
import { ClassicBalanceStrategy } from '../../../../src/domain/balance/ClassicBalanceStrategy';
import { InMemorySettlementRepository } from '../../../support/InMemorySettlementRepository';
import { GroupId } from '../../../../src/domain/group/GroupId';

const KEY = '5b76ec1c-1d89-455f-8dfc-f93d5c4b91f2';

function mercado(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: 'Mercado',
    paidBy: 'usr_juan',
    amount: '100',
    currency: 'COP',
    expenseDate: '2026-11-12T00:00:00Z',
    split: {
      type: 'EQUAL',
      participants: [{ userId: 'usr_juan' }, { userId: 'usr_ana' }, { userId: 'usr_eva' }],
    },
    ...overrides,
  };
}

function setUp(juanRole: 'MEMBER' | 'READ_ONLY' = 'MEMBER'): {
  createExpense: CreateExpenseUseCase;
  expenses: InMemoryExpenseRepository;
  scenario: ReturnType<typeof invitationScenario>;
} {
  const scenario = invitationScenario();
  scenario.joinAs('grp_casa', juanRole);
  scenario.addMember('grp_casa', 'usr_eva', 'Eva', 'MEMBER');
  const expenses = new InMemoryExpenseRepository();
  let sequence = 0;
  const createExpense = new CreateExpenseUseCase(
    scenario.groups,
    expenses,
    () => `exp_${++sequence}`,
    () => NOW,
  );
  return { createExpense, expenses, scenario };
}

describe('CreateExpenseUseCase', () => {
  it('shouldCreateAnEqualExpenseWithTheGroupProfileAndReturnItsShares', async () => {
    const { createExpense, expenses } = setUp();

    const view = await createExpense.execute({
      actor: juan,
      groupId: 'grp_casa',
      requestId: 'req_1',
      idempotencyKey: KEY,
      input: mercado(),
    });

    expect(view).toEqual({
      id: 'exp_1',
      groupId: 'grp_casa',
      title: 'Mercado',
      description: null,
      categoryId: null,
      paidBy: 'usr_juan',
      originalAmount: '100',
      currency: 'COP',
      exchangeRate: '1',
      convertedAmount: '100',
      calculationProfileVersion: 1,
      expenseDate: '2026-11-12T00:00:00.000Z',
      expenseTime: null,
      split: {
        type: 'EQUAL',
        participants: [
          { userId: 'usr_ana', amount: '34' },
          { userId: 'usr_eva', amount: '33' },
          { userId: 'usr_juan', amount: '33' },
        ],
      },
      status: 'ACTIVE',
      resourceVersion: 1,
      createdBy: 'usr_juan',
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    expect(expenses.stored.map((expense) => expense.id.toString())).toEqual(['exp_1']);
  });

  it('shouldCreateAnExpensePaidByAnActiveMemberOtherThanTheActor', async () => {
    const { createExpense, expenses } = setUp();

    const view = await createExpense.execute({
      actor: juan,
      groupId: 'grp_casa',
      requestId: 'req_1',
      idempotencyKey: KEY,
      input: mercado({
        paidBy: 'usr_ana',
        split: { type: 'EQUAL', participants: [{ userId: 'usr_juan' }, { userId: 'usr_eva' }] },
      }),
    });

    expect(view.paidBy).toBe('usr_ana');
    expect(view.createdBy).toBe('usr_juan');
    expect(view.split.participants).toEqual([
      { userId: 'usr_eva', amount: '50' },
      { userId: 'usr_juan', amount: '50' },
    ]);
    expect(expenses.stored.map((expense) => expense.paidBy.toString())).toEqual(['usr_ana']);
  });

  it('shouldRejectAPayerOrParticipantWhoIsNotAnActiveMemberWithoutStoringAnything', async () => {
    const { createExpense, expenses } = setUp();
    const notMember: unknown = expect.objectContaining({ code: 'MEMBER_NOT_ACTIVE' });

    await expect(
      createExpense.execute({
        actor: juan,
        groupId: 'grp_casa',
        requestId: 'req_1',
        idempotencyKey: KEY,
        input: mercado({ paidBy: 'usr_zoe' }),
      }),
    ).rejects.toThrow(notMember);
    await expect(
      createExpense.execute({
        actor: juan,
        groupId: 'grp_casa',
        requestId: 'req_1',
        idempotencyKey: KEY,
        input: mercado({
          split: { type: 'EQUAL', participants: [{ userId: 'usr_juan' }, { userId: 'usr_zoe' }] },
        }),
      }),
    ).rejects.toThrow(notMember);
    expect(expenses.stored).toEqual([]);
  });

  it('shouldRegisterACustomExpenseAndReflectItInTheBalances', async () => {
    const { createExpense, expenses, scenario } = setUp();

    const view = await createExpense.execute({
      actor: juan,
      groupId: 'grp_casa',
      requestId: 'req_1',
      idempotencyKey: KEY,
      input: mercado({
        amount: '200000',
        split: {
          type: 'CUSTOM',
          participants: [
            { userId: 'usr_ana', amount: '50000' },
            { userId: 'usr_eva', percentage: '50' },
            { userId: 'usr_juan', percentage: '50' },
          ],
        },
      }),
    });

    expect(view.split).toEqual({
      type: 'CUSTOM',
      participants: [
        { userId: 'usr_ana', amount: '50000' },
        { userId: 'usr_eva', amount: '75000', percentage: '50' },
        { userId: 'usr_juan', amount: '75000', percentage: '50' },
      ],
    });
    // El balance se lee del mismo repositorio de gastos donde se registró el gasto.
    const balances = new GetGroupBalancesUseCase(
      scenario.groups,
      expenses,
      new ClassicBalanceStrategy(),
      () => NOW,
      new InMemorySettlementRepository(),
    );
    const { members } = await balances.execute({ actor: juan, groupId: 'grp_casa' });
    expect(members.map(({ userId, balance }) => [userId, balance])).toEqual([
      ['usr_ana', '-50000'],
      ['usr_eva', '-75000'],
      ['usr_juan', '125000'],
    ]);
  });

  it('shouldTreatTheSameCustomRequestAsIdempotentAndADifferentOneAsAConflict', async () => {
    const { createExpense, expenses } = setUp();
    const custom = (fixedUser: string): Record<string, unknown> =>
      mercado({
        amount: '200000',
        split: {
          type: 'CUSTOM',
          participants: ['usr_ana', 'usr_eva', 'usr_juan'].map((userId) =>
            userId === fixedUser ? { userId, amount: '50000' } : { userId, percentage: '50' },
          ),
        },
      });
    const command = {
      actor: juan,
      groupId: 'grp_casa',
      requestId: 'req_1',
      idempotencyKey: KEY,
      input: custom('usr_ana'),
    };

    const first = await createExpense.execute(command);
    const retry = await createExpense.execute(command);

    expect(retry).toEqual(first);
    // Mismos participantes y mismo monto, pero el importe fijo es de otra persona.
    await expect(createExpense.execute({ ...command, input: custom('usr_eva') })).rejects.toThrow(
      expect.objectContaining({ code: 'IDEMPOTENCY_CONFLICT' }),
    );
    expect(expenses.stored.map((expense) => expense.id.toString())).toEqual(['exp_1']);
  });

  it('shouldReturnTheSameExpenseForARepeatedKeyAndRejectTheKeyWithAnotherBody', async () => {
    const { createExpense, expenses } = setUp();
    const command = {
      actor: juan,
      groupId: 'grp_casa',
      requestId: 'req_1',
      idempotencyKey: KEY,
      input: mercado(),
    };

    const first = await createExpense.execute(command);
    const retry = await createExpense.execute(command);

    expect(retry).toEqual(first);
    await expect(
      createExpense.execute({ ...command, input: mercado({ amount: '200' }) }),
    ).rejects.toThrow(expect.objectContaining({ code: 'IDEMPOTENCY_CONFLICT' }));
    expect(expenses.stored.map((expense) => expense.id.toString())).toEqual(['exp_1']);
  });

  it('shouldRequireAUuidIdempotencyKey', async () => {
    const { createExpense, expenses } = setUp();

    for (const idempotencyKey of [undefined, '', 'reintento-1']) {
      await expect(
        createExpense.execute({
          actor: juan,
          groupId: 'grp_casa',
          requestId: 'req_1',
          idempotencyKey,
          input: mercado(),
        }),
        String(idempotencyKey),
      ).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        details: [{ field: 'Idempotency-Key', reason: 'must_be_uuid' }],
      });
    }
    expect(expenses.stored).toEqual([]);
  });

  it.each(['GROUP_NOT_FOUND', 'GROUP_ARCHIVED', 'PERMISSION_DENIED', 'MEMBER_NOT_ACTIVE'] as const)(
    'shouldReportAnExpenseWriteRejectedAs%s',
    async (status) => {
      const { createExpense, expenses } = setUp();
      vi.spyOn(expenses, 'createIdempotent').mockResolvedValueOnce({ status });

      await expect(
        createExpense.execute({
          actor: juan,
          groupId: 'grp_casa',
          requestId: 'req_1',
          idempotencyKey: KEY,
          input: mercado(),
        }),
      ).rejects.toMatchObject({ code: status });
      expect(expenses.stored).toEqual([]);
    },
  );

  it('shouldDenyReadOnlyRejectAnArchivedGroupAndHideTheGroupFromNonMembers', async () => {
    const readOnly = setUp('READ_ONLY');
    await expect(
      readOnly.createExpense.execute({
        actor: juan,
        groupId: 'grp_casa',
        requestId: 'req_1',
        idempotencyKey: KEY,
        input: mercado(),
      }),
    ).rejects.toThrow(expect.objectContaining({ code: 'PERMISSION_DENIED' }));

    const archived = setUp();
    await archived.scenario.groups.archive(GroupId.fromString('grp_casa'), ana.userId, NOW);
    await expect(
      archived.createExpense.execute({
        actor: juan,
        groupId: 'grp_casa',
        requestId: 'req_1',
        idempotencyKey: KEY,
        input: mercado(),
      }),
    ).rejects.toThrow(expect.objectContaining({ code: 'GROUP_ARCHIVED' }));

    const outsider = setUp();
    await expect(
      outsider.createExpense.execute({
        actor: juan,
        groupId: 'grp_playa',
        requestId: 'req_1',
        idempotencyKey: KEY,
        input: mercado(),
      }),
    ).rejects.toThrow(expect.objectContaining({ code: 'GROUP_NOT_FOUND' }));
    expect([readOnly, archived, outsider].flatMap(({ expenses }) => expenses.stored)).toEqual([]);
  });
});
