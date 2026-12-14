import { LeaveGroupUseCase } from '../../src/application/group/LeaveGroupUseCase';
import { DeleteExpenseUseCase } from '../../src/application/expense/DeleteExpenseUseCase';
import { RestoreExpenseUseCase } from '../../src/application/expense/RestoreExpenseUseCase';
import { AuthenticatedActor } from '../../src/domain/auth/AuthenticatedActor';
import { GetGroupBalancesUseCase } from '../../src/application/balance/GetGroupBalancesUseCase';
import { CreateExpenseUseCase } from '../../src/application/expense/CreateExpenseUseCase';
import { CancelSettlementUseCase } from '../../src/application/settlement/CancelSettlementUseCase';
import { ConfirmSettlementUseCase } from '../../src/application/settlement/ConfirmSettlementUseCase';
import { CreateSettlementUseCase } from '../../src/application/settlement/CreateSettlementUseCase';
import { ListSettlementsUseCase } from '../../src/application/settlement/ListSettlementsUseCase';
import { RejectSettlementUseCase } from '../../src/application/settlement/RejectSettlementUseCase';
import {
  SettlementWriteCommand,
  SettlementWrites,
} from '../../src/application/settlement/SettlementWrites';
import { ClassicBalanceStrategy } from '../../src/domain/balance/ClassicBalanceStrategy';
import { Email } from '../../src/domain/user/Email';
import { UserId } from '../../src/domain/user/UserId';
import { InMemoryExpenseRepository } from './InMemoryExpenseRepository';
import { InMemorySettlementRepository } from './InMemorySettlementRepository';
import { invitationScenario, juan, NOW } from './invitationScenario';

interface SettlementScenario extends Pick<
  ReturnType<typeof invitationScenario>,
  'groups' | 'users' | 'addMember'
> {
  owner: AuthenticatedActor;
  groupId: string;
  settlements: InMemorySettlementRepository;
  balances: GetGroupBalancesUseCase;
  createSettlementUseCase: CreateSettlementUseCase;
  confirmSettlementUseCase: ConfirmSettlementUseCase;
  cancelSettlementUseCase: CancelSettlementUseCase;
  rejectSettlementUseCase: RejectSettlementUseCase;
  listSettlementsUseCase: ListSettlementsUseCase;
  paymentInput: { fromUser: string; toUser: string; amount: string };
  command: SettlementWriteCommand & { idempotencyKey: string };
  confirmation: SettlementWriteCommand & { idempotencyKey: string; ifMatch: string };
  now: () => Date;
  leaveWithFormerDebt: () => Promise<void>;
  clearRemainingBalance: () => Promise<void>;
  leave: LeaveGroupUseCase;
}

export async function settlementScenario(): Promise<SettlementScenario> {
  const { groups, users, joinAs, addMember } = invitationScenario();
  const owner = {
    userId: UserId.fromString('usr_ana'),
    email: Email.fromString('ana@example.com'),
    displayName: 'Ana',
    photoUrl: null,
  };
  const groupId = 'grp_casa';
  joinAs(groupId, 'MEMBER');
  const expenses = new InMemoryExpenseRepository();
  const settlements = new InMemorySettlementRepository();
  const now = (): Date => NOW;
  const balances = new GetGroupBalancesUseCase(
    groups,
    expenses,
    new ClassicBalanceStrategy(),
    now,
    settlements,
  );
  let sequence = 0;
  const generateId = (): string => `set_${String(++sequence)}`;
  const writes = new SettlementWrites(balances, settlements, generateId);
  const createSettlementUseCase = new CreateSettlementUseCase(writes, generateId, now);
  const confirmSettlementUseCase = new ConfirmSettlementUseCase(writes, now);
  const listSettlementsUseCase = new ListSettlementsUseCase(groups, settlements);
  let expenseSequence = 0;
  const createExpense = new CreateExpenseUseCase(
    groups,
    expenses,
    () => `exp_${++expenseSequence}`,
    now,
  );
  const expenseInput = {
    title: 'Hotel',
    paidBy: 'usr_ana',
    currency: 'COP',
    amount: '100',
    expenseDate: '2026-11-12T00:00:00Z',
    split: { type: 'EQUAL', participants: [{ userId: 'usr_juan' }] },
  };
  const expense = await createExpense.execute({
    actor: owner,
    groupId,
    requestId: 'req_1',
    idempotencyKey: crypto.randomUUID(),
    input: expenseInput,
  });
  const leave = new LeaveGroupUseCase(groups, balances, now);
  const expenseCommand = { actor: owner, groupId, requestId: 'req_1', expenseId: expense.id };
  const paymentInput = { fromUser: 'usr_juan', toUser: 'usr_ana', amount: '60' };
  const command = { actor: juan, groupId, idempotencyKey: crypto.randomUUID(), requestId: 'req_1' };
  const confirmation = {
    ...command,
    actor: owner,
    idempotencyKey: crypto.randomUUID(),
    ifMatch: '1',
  };
  return {
    owner,
    groups,
    users,
    addMember,
    groupId,
    settlements,
    balances,
    createSettlementUseCase,
    confirmSettlementUseCase,
    cancelSettlementUseCase: new CancelSettlementUseCase(writes),
    rejectSettlementUseCase: new RejectSettlementUseCase(writes),
    listSettlementsUseCase,
    paymentInput,
    command,
    confirmation,
    now,
    leave,
    leaveWithFormerDebt: async (): Promise<void> => {
      await new DeleteExpenseUseCase(groups, expenses, now).execute({
        ...expenseCommand,
        ifMatch: '1',
      });
      await leave.execute(command);
      await new RestoreExpenseUseCase(groups, expenses, now).execute({
        ...expenseCommand,
        ifMatch: '2',
      });
    },
    clearRemainingBalance: async (): Promise<void> => {
      await createExpense.execute({
        actor: owner,
        groupId,
        requestId: 'req_1',
        idempotencyKey: crypto.randomUUID(),
        input: {
          ...expenseInput,
          paidBy: 'usr_juan',
          amount: '40',
          split: { type: 'EQUAL', participants: [{ userId: 'usr_ana' }] },
        },
      });
    },
  };
}
