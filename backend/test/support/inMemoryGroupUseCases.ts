import { RateLimiter, RateLimiters } from '../../src/presentation/http/middleware/rateLimit';
import { CancelSettlementUseCase } from '../../src/application/settlement/CancelSettlementUseCase';
import { ConfirmSettlementUseCase } from '../../src/application/settlement/ConfirmSettlementUseCase';
import { CreateSettlementUseCase } from '../../src/application/settlement/CreateSettlementUseCase';
import { ListSettlementsUseCase } from '../../src/application/settlement/ListSettlementsUseCase';
import { RejectSettlementUseCase } from '../../src/application/settlement/RejectSettlementUseCase';
import { VoidSettlementUseCase } from '../../src/application/settlement/VoidSettlementUseCase';
import { SettlementWrites } from '../../src/application/settlement/SettlementWrites';
import { InMemorySettlementRepository } from './InMemorySettlementRepository';
import { GetExpenseUseCase } from '../../src/application/expense/GetExpenseUseCase';
import { ClassicBalanceStrategy } from '../../src/domain/balance/ClassicBalanceStrategy';
import { CreateGroupUseCase } from '../../src/application/group/CreateGroupUseCase';
import { ListMyGroupsUseCase } from '../../src/application/group/ListMyGroupsUseCase';
import { GetGroupCalculationProfileUseCase } from '../../src/application/group/GetGroupCalculationProfileUseCase';
import { GetGroupUseCase } from '../../src/application/group/GetGroupUseCase';
import {
  DEFAULT_PUBLISHED_PROFILE,
  InMemoryCalculationProfileRepository,
} from './InMemoryCalculationProfileRepository';
import { ListGroupMembersUseCase } from '../../src/application/group/ListGroupMembersUseCase';
import { ChangeMemberRoleUseCase } from '../../src/application/group/ChangeMemberRoleUseCase';
import { RemoveMemberUseCase } from '../../src/application/group/RemoveMemberUseCase';
import { ArchiveGroupUseCase } from '../../src/application/group/ArchiveGroupUseCase';
import { LeaveGroupUseCase } from '../../src/application/group/LeaveGroupUseCase';
import { UpdateGroupUseCase } from '../../src/application/group/UpdateGroupUseCase';
import { ListInviteContactsUseCase } from '../../src/application/invitation/ListInviteContactsUseCase';
import { InviteMemberUseCase } from '../../src/application/invitation/InviteMemberUseCase';
import { ListMyInvitationsUseCase } from '../../src/application/invitation/ListMyInvitationsUseCase';
import { AcceptInvitationUseCase } from '../../src/application/invitation/AcceptInvitationUseCase';
import { DeclineInvitationUseCase } from '../../src/application/invitation/DeclineInvitationUseCase';
import { CreateInviteLinkUseCase } from '../../src/application/invitation/CreateInviteLinkUseCase';
import { GetInviteLinkUseCase } from '../../src/application/invitation/GetInviteLinkUseCase';
import { JoinGroupWithInviteLinkUseCase } from '../../src/application/invitation/JoinGroupWithInviteLinkUseCase';
import { InMemoryInviteLinkRepository } from './InMemoryInviteLinkRepository';
import { InMemoryExpenseRepository } from './InMemoryExpenseRepository';
import { DeleteExpenseUseCase } from '../../src/application/expense/DeleteExpenseUseCase';
import { RestoreExpenseUseCase } from '../../src/application/expense/RestoreExpenseUseCase';
import { UpdateExpenseUseCase } from '../../src/application/expense/UpdateExpenseUseCase';
import { CreateExpenseUseCase } from '../../src/application/expense/CreateExpenseUseCase';
import { ListExpensesUseCase } from '../../src/application/expense/ListExpensesUseCase';
import { GetGroupBalancesUseCase } from '../../src/application/balance/GetGroupBalancesUseCase';
import { GetSettlementSuggestionsUseCase } from '../../src/application/balance/GetSettlementSuggestionsUseCase';
import { MinimumTransactionsStrategy } from '../../src/domain/settlement/MinimumTransactionsStrategy';
import { InMemoryGroupRepository } from './InMemoryGroupRepository';
import { InMemoryInvitationRepository } from './InMemoryInvitationRepository';
import { InMemoryUserRepository } from './InMemoryUserRepository';

/** Casos de uso de grupos sobre repositorios en memoria, para armar AppDependencies en pruebas. */
export function inMemoryGroupUseCases(now: () => Date = () => new Date('2026-11-12T15:00:00Z')): {
  rateLimiters: RateLimiters;
  createGroupUseCase: CreateGroupUseCase;
  listMyGroupsUseCase: ListMyGroupsUseCase;
  getGroupUseCase: GetGroupUseCase;
  getGroupCalculationProfileUseCase: GetGroupCalculationProfileUseCase;
  listGroupMembersUseCase: ListGroupMembersUseCase;
  changeMemberRoleUseCase: ChangeMemberRoleUseCase;
  removeMemberUseCase: RemoveMemberUseCase;
  leaveGroupUseCase: LeaveGroupUseCase;
  archiveGroupUseCase: ArchiveGroupUseCase;
  updateGroupUseCase: UpdateGroupUseCase;
  inviteMemberUseCase: InviteMemberUseCase;
  listInviteContactsUseCase: ListInviteContactsUseCase;
  listMyInvitationsUseCase: ListMyInvitationsUseCase;
  acceptInvitationUseCase: AcceptInvitationUseCase;
  declineInvitationUseCase: DeclineInvitationUseCase;
  createInviteLinkUseCase: CreateInviteLinkUseCase;
  getInviteLinkUseCase: GetInviteLinkUseCase;
  joinGroupWithInviteLinkUseCase: JoinGroupWithInviteLinkUseCase;
  createExpenseUseCase: CreateExpenseUseCase;
  deleteExpenseUseCase: DeleteExpenseUseCase;
  restoreExpenseUseCase: RestoreExpenseUseCase;
  updateExpenseUseCase: UpdateExpenseUseCase;
  listExpensesUseCase: ListExpensesUseCase;
  getGroupBalancesUseCase: GetGroupBalancesUseCase;
  createSettlementUseCase: CreateSettlementUseCase;
  listSettlementsUseCase: ListSettlementsUseCase;
  confirmSettlementUseCase: ConfirmSettlementUseCase;
  cancelSettlementUseCase: CancelSettlementUseCase;
  rejectSettlementUseCase: RejectSettlementUseCase;
  voidSettlementUseCase: VoidSettlementUseCase;
  getSettlementSuggestionsUseCase: GetSettlementSuggestionsUseCase;
  getExpenseUseCase: GetExpenseUseCase;
} {
  const users = new InMemoryUserRepository();
  const groups = new InMemoryGroupRepository(users);
  const invitations = new InMemoryInvitationRepository(groups, users);
  const links = new InMemoryInviteLinkRepository(groups);
  const expenses = new InMemoryExpenseRepository();
  const hashCode = (code: string): Promise<string> => Promise.resolve(`sha256(${code})`);
  const settlements = new InMemorySettlementRepository();
  const getGroupBalancesUseCase = new GetGroupBalancesUseCase(
    groups,
    expenses,
    new ClassicBalanceStrategy(),
    now,
    settlements,
  );
  let sequence = 0;
  const generateId = (): string => `set_${String((sequence += 1))}`;
  const settlementWrites = new SettlementWrites(getGroupBalancesUseCase, settlements, generateId);
  const unlimited: RateLimiter = {
    limit: (): Promise<{ success: boolean }> => Promise.resolve({ success: true }),
  };
  return {
    rateLimiters: { anonymous: unlimited, reads: unlimited, mutations: unlimited },
    createGroupUseCase: new CreateGroupUseCase(
      groups,
      users,
      () => `grp_${String((sequence += 1))}`,
      now,
    ),
    listMyGroupsUseCase: new ListMyGroupsUseCase(groups),
    getGroupUseCase: new GetGroupUseCase(groups),
    getGroupCalculationProfileUseCase: new GetGroupCalculationProfileUseCase(
      groups,
      new InMemoryCalculationProfileRepository([DEFAULT_PUBLISHED_PROFILE]),
    ),
    listGroupMembersUseCase: new ListGroupMembersUseCase(groups),
    changeMemberRoleUseCase: new ChangeMemberRoleUseCase(groups, now),
    removeMemberUseCase: new RemoveMemberUseCase(groups, getGroupBalancesUseCase, now),
    leaveGroupUseCase: new LeaveGroupUseCase(groups, getGroupBalancesUseCase, now),
    archiveGroupUseCase: new ArchiveGroupUseCase(groups, getGroupBalancesUseCase, now),
    updateGroupUseCase: new UpdateGroupUseCase(groups, now),
    listInviteContactsUseCase: new ListInviteContactsUseCase(groups, {
      isAllowed: () => Promise.resolve(true),
    }),
    inviteMemberUseCase: new InviteMemberUseCase(
      groups,
      { isAllowed: () => Promise.resolve(true) },
      invitations,
      () => `inv_${String((sequence += 1))}`,
      now,
    ),
    listMyInvitationsUseCase: new ListMyInvitationsUseCase(invitations, now),
    acceptInvitationUseCase: new AcceptInvitationUseCase(invitations, groups, users, now),
    declineInvitationUseCase: new DeclineInvitationUseCase(invitations, now),
    createInviteLinkUseCase: new CreateInviteLinkUseCase(
      groups,
      links,
      () => `lnk_${String((sequence += 1))}`,
      () => `codigo-${String(sequence)}`,
      hashCode,
      now,
    ),
    getInviteLinkUseCase: new GetInviteLinkUseCase(links, hashCode, now),
    joinGroupWithInviteLinkUseCase: new JoinGroupWithInviteLinkUseCase(
      links,
      groups,
      users,
      hashCode,
      now,
    ),
    deleteExpenseUseCase: new DeleteExpenseUseCase(groups, expenses, now),
    restoreExpenseUseCase: new RestoreExpenseUseCase(groups, expenses, now),
    updateExpenseUseCase: new UpdateExpenseUseCase(
      groups,
      expenses,
      () => `rev_${String((sequence += 1))}`,
      now,
    ),
    createExpenseUseCase: new CreateExpenseUseCase(
      groups,
      expenses,
      () => `exp_${String((sequence += 1))}`,
      now,
    ),
    listExpensesUseCase: new ListExpensesUseCase(groups, expenses),
    getExpenseUseCase: new GetExpenseUseCase(groups, expenses),
    getGroupBalancesUseCase,
    createSettlementUseCase: new CreateSettlementUseCase(settlementWrites, generateId, now),
    listSettlementsUseCase: new ListSettlementsUseCase(groups, settlements),
    confirmSettlementUseCase: new ConfirmSettlementUseCase(settlementWrites, now),
    cancelSettlementUseCase: new CancelSettlementUseCase(settlementWrites),
    rejectSettlementUseCase: new RejectSettlementUseCase(settlementWrites),
    voidSettlementUseCase: new VoidSettlementUseCase(settlementWrites, generateId, now),
    getSettlementSuggestionsUseCase: new GetSettlementSuggestionsUseCase(
      getGroupBalancesUseCase,
      new MinimumTransactionsStrategy(),
    ),
  };
}
