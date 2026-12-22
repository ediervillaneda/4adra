import { CancelSettlementUseCase } from '../application/settlement/CancelSettlementUseCase';
import { ConfirmSettlementUseCase } from '../application/settlement/ConfirmSettlementUseCase';
import { CreateSettlementUseCase } from '../application/settlement/CreateSettlementUseCase';
import { ListSettlementsUseCase } from '../application/settlement/ListSettlementsUseCase';
import { RejectSettlementUseCase } from '../application/settlement/RejectSettlementUseCase';
import { VoidSettlementUseCase } from '../application/settlement/VoidSettlementUseCase';
import { SettlementWrites } from '../application/settlement/SettlementWrites';
import { D1SettlementRepository } from '../infrastructure/d1/D1SettlementRepository';
import { GetExpenseUseCase } from '../application/expense/GetExpenseUseCase';
import { ClassicBalanceStrategy } from '../domain/balance/ClassicBalanceStrategy';
import { Hono } from 'hono';
import { v7 as uuidv7 } from 'uuid';
import { createApp } from './http/createApp';
import { AppEnv } from './http/AppEnv';
import { createAuth } from '../infrastructure/auth/createAuth';
import { parseTrustedOrigins } from '../infrastructure/auth/parseTrustedOrigins';
import { devSignInEmail } from '../infrastructure/auth/devSignInEmail';
import { betterAuthSessionLookup } from '../infrastructure/auth/betterAuthSessionLookup';
import { BetterAuthAuthenticationProvider } from '../infrastructure/auth/BetterAuthAuthenticationProvider';
import { D1UserRepository } from '../infrastructure/d1/D1UserRepository';
import { D1AuditLogWriter } from '../infrastructure/d1/D1AuditLogWriter';
import { D1AllowedEmailRepository } from '../infrastructure/d1/D1AllowedEmailRepository';
import { D1GroupRepository } from '../infrastructure/d1/D1GroupRepository';
import { D1InvitationRepository } from '../infrastructure/d1/D1InvitationRepository';
import { D1InviteLinkRepository } from '../infrastructure/d1/D1InviteLinkRepository';
import { D1ExpenseRepository } from '../infrastructure/d1/D1ExpenseRepository';
import { DeleteExpenseUseCase } from '../application/expense/DeleteExpenseUseCase';
import { RestoreExpenseUseCase } from '../application/expense/RestoreExpenseUseCase';
import { UpdateExpenseUseCase } from '../application/expense/UpdateExpenseUseCase';
import { CreateExpenseUseCase } from '../application/expense/CreateExpenseUseCase';
import { ListExpensesUseCase } from '../application/expense/ListExpensesUseCase';
import { GetGroupBalancesUseCase } from '../application/balance/GetGroupBalancesUseCase';
import { GetSettlementSuggestionsUseCase } from '../application/balance/GetSettlementSuggestionsUseCase';
import { MinimumTransactionsStrategy } from '../domain/settlement/MinimumTransactionsStrategy';
import { generateInviteCode, hashInviteCode } from '../infrastructure/crypto/inviteCode';
import { Email } from '../domain/user/Email';
import { GetCurrentUserProfileUseCase } from '../application/user/GetCurrentUserProfileUseCase';
import { UpdateCurrentUserProfileUseCase } from '../application/user/UpdateCurrentUserProfileUseCase';
import { CreateGroupUseCase } from '../application/group/CreateGroupUseCase';
import { ListMyGroupsUseCase } from '../application/group/ListMyGroupsUseCase';
import { GetGroupCalculationProfileUseCase } from '../application/group/GetGroupCalculationProfileUseCase';
import { D1CalculationProfileRepository } from '../infrastructure/d1/D1CalculationProfileRepository';
import { GetGroupUseCase } from '../application/group/GetGroupUseCase';
import { ListGroupMembersUseCase } from '../application/group/ListGroupMembersUseCase';
import { ChangeMemberRoleUseCase } from '../application/group/ChangeMemberRoleUseCase';
import { RemoveMemberUseCase } from '../application/group/RemoveMemberUseCase';
import { ArchiveGroupUseCase } from '../application/group/ArchiveGroupUseCase';
import { LeaveGroupUseCase } from '../application/group/LeaveGroupUseCase';
import { UpdateGroupUseCase } from '../application/group/UpdateGroupUseCase';
import { ListInviteContactsUseCase } from '../application/invitation/ListInviteContactsUseCase';
import { InviteMemberUseCase } from '../application/invitation/InviteMemberUseCase';
import { ListMyInvitationsUseCase } from '../application/invitation/ListMyInvitationsUseCase';
import { AcceptInvitationUseCase } from '../application/invitation/AcceptInvitationUseCase';
import { DeclineInvitationUseCase } from '../application/invitation/DeclineInvitationUseCase';
import { CreateInviteLinkUseCase } from '../application/invitation/CreateInviteLinkUseCase';
import { GetInviteLinkUseCase } from '../application/invitation/GetInviteLinkUseCase';
import { JoinGroupWithInviteLinkUseCase } from '../application/invitation/JoinGroupWithInviteLinkUseCase';

/** Único lugar que instancia dependencias concretas a partir de los bindings del Worker. */
export function composeApp(env: Env): Hono<AppEnv> {
  const allowedEmails = new D1AllowedEmailRepository(env.DB);
  const userRepository = new D1UserRepository(env.DB);
  const groupRepository = new D1GroupRepository(env.DB);
  const invitationRepository = new D1InvitationRepository(env.DB);
  const inviteLinkRepository = new D1InviteLinkRepository(env.DB);
  const expenseRepository = new D1ExpenseRepository(env.DB);
  // Solo desarrollo (ver devSignInEmail): en producción siempre es null.
  const devEmail = devSignInEmail(env.DEV_LOGIN_EMAIL, env.BETTER_AUTH_URL);
  const auth = createAuth({
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
    isSignUpAllowed: (email) => allowedEmails.isAllowed(Email.fromString(email)),
    trustedOrigins: parseTrustedOrigins(env.TRUSTED_ORIGINS),
    ...(devEmail
      ? {
          devSignIn: {
            defaultEmail: devEmail,
            isAllowed: (email: string): Promise<boolean> =>
              allowedEmails.isAllowed(Email.fromString(email)),
          },
        }
      : {}),
  });

  const settlements = new D1SettlementRepository(env.DB);
  const now = (): Date => new Date();
  const getGroupBalancesUseCase = new GetGroupBalancesUseCase(
    groupRepository,
    expenseRepository,
    new ClassicBalanceStrategy(),
    now,
    settlements,
  );
  const settlementWrites = new SettlementWrites(getGroupBalancesUseCase, settlements, uuidv7);
  return createApp({
    authenticationProvider: new BetterAuthAuthenticationProvider(betterAuthSessionLookup(auth)),
    auditLogWriter: new D1AuditLogWriter(env.DB, () => uuidv7()),
    getCurrentUserProfileUseCase: new GetCurrentUserProfileUseCase(
      userRepository,
      () => new Date(),
    ),
    updateCurrentUserProfileUseCase: new UpdateCurrentUserProfileUseCase(
      userRepository,
      () => new Date(),
    ),
    createGroupUseCase: new CreateGroupUseCase(
      groupRepository,
      userRepository,
      () => uuidv7(),
      () => new Date(),
    ),
    listMyGroupsUseCase: new ListMyGroupsUseCase(groupRepository),
    getGroupUseCase: new GetGroupUseCase(groupRepository),
    getGroupCalculationProfileUseCase: new GetGroupCalculationProfileUseCase(
      groupRepository,
      new D1CalculationProfileRepository(env.DB),
    ),
    listGroupMembersUseCase: new ListGroupMembersUseCase(groupRepository),
    changeMemberRoleUseCase: new ChangeMemberRoleUseCase(groupRepository, () => new Date()),
    removeMemberUseCase: new RemoveMemberUseCase(groupRepository, getGroupBalancesUseCase, now),
    leaveGroupUseCase: new LeaveGroupUseCase(groupRepository, getGroupBalancesUseCase, now),
    archiveGroupUseCase: new ArchiveGroupUseCase(
      groupRepository,
      getGroupBalancesUseCase,
      () => new Date(),
    ),
    updateGroupUseCase: new UpdateGroupUseCase(groupRepository, () => new Date()),
    listInviteContactsUseCase: new ListInviteContactsUseCase(groupRepository, allowedEmails),
    inviteMemberUseCase: new InviteMemberUseCase(
      groupRepository,
      allowedEmails,
      invitationRepository,
      () => uuidv7(),
      () => new Date(),
    ),
    listMyInvitationsUseCase: new ListMyInvitationsUseCase(invitationRepository, () => new Date()),
    acceptInvitationUseCase: new AcceptInvitationUseCase(
      invitationRepository,
      groupRepository,
      userRepository,
      () => new Date(),
    ),
    declineInvitationUseCase: new DeclineInvitationUseCase(invitationRepository, () => new Date()),
    createInviteLinkUseCase: new CreateInviteLinkUseCase(
      groupRepository,
      inviteLinkRepository,
      () => uuidv7(),
      generateInviteCode,
      hashInviteCode,
      () => new Date(),
    ),
    getInviteLinkUseCase: new GetInviteLinkUseCase(
      inviteLinkRepository,
      hashInviteCode,
      () => new Date(),
    ),
    joinGroupWithInviteLinkUseCase: new JoinGroupWithInviteLinkUseCase(
      inviteLinkRepository,
      groupRepository,
      userRepository,
      hashInviteCode,
      () => new Date(),
    ),
    authHandler: (request) => auth.handler(request),
    generateRequestId: () => crypto.randomUUID(),
    rateLimiters: {
      anonymous: env.ANONYMOUS_LIMITER,
      reads: env.READ_LIMITER,
      mutations: env.MUTATION_LIMITER,
    },
    deleteExpenseUseCase: new DeleteExpenseUseCase(
      groupRepository,
      expenseRepository,
      () => new Date(),
    ),
    restoreExpenseUseCase: new RestoreExpenseUseCase(
      groupRepository,
      expenseRepository,
      () => new Date(),
    ),
    updateExpenseUseCase: new UpdateExpenseUseCase(
      groupRepository,
      expenseRepository,
      uuidv7,
      () => new Date(),
    ),
    createExpenseUseCase: new CreateExpenseUseCase(
      groupRepository,
      expenseRepository,
      () => uuidv7(),
      () => new Date(),
    ),
    listExpensesUseCase: new ListExpensesUseCase(groupRepository, expenseRepository),
    getExpenseUseCase: new GetExpenseUseCase(groupRepository, expenseRepository),
    getGroupBalancesUseCase,
    createSettlementUseCase: new CreateSettlementUseCase(settlementWrites, uuidv7, now),
    listSettlementsUseCase: new ListSettlementsUseCase(groupRepository, settlements),
    confirmSettlementUseCase: new ConfirmSettlementUseCase(settlementWrites, now),
    cancelSettlementUseCase: new CancelSettlementUseCase(settlementWrites),
    rejectSettlementUseCase: new RejectSettlementUseCase(settlementWrites),
    voidSettlementUseCase: new VoidSettlementUseCase(
      settlementWrites,
      () => crypto.randomUUID(),
      () => new Date(),
    ),
    getSettlementSuggestionsUseCase: new GetSettlementSuggestionsUseCase(
      getGroupBalancesUseCase,
      new MinimumTransactionsStrategy(),
    ),
  });
}
