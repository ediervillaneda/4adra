import { getCategoriesHandler } from './categories';
import { CancelSettlementUseCase } from '../../application/settlement/CancelSettlementUseCase';
import { ConfirmSettlementUseCase } from '../../application/settlement/ConfirmSettlementUseCase';
import { CreateSettlementUseCase } from '../../application/settlement/CreateSettlementUseCase';
import { ListSettlementsUseCase } from '../../application/settlement/ListSettlementsUseCase';
import { RejectSettlementUseCase } from '../../application/settlement/RejectSettlementUseCase';
import { VoidSettlementUseCase } from '../../application/settlement/VoidSettlementUseCase';
import {
  createGetSettlementsHandler,
  createPostSettlementTransitionHandler,
  createPostSettlementHandler,
} from './settlements/settlementsController';
import { Hono } from 'hono';
import { AppEnv } from './AppEnv';
import { requestIdMiddleware } from './middleware/requestId';
import { authenticateMiddleware } from './middleware/authenticate';
import { auditTrailMiddleware } from './middleware/auditTrail';
import { handleError } from './middleware/errorHandler';
import { errorEnvelope } from './responseEnvelope';
import { authRoutesRateLimit, RateLimiters, userRateLimit } from './middleware/rateLimit';
import { createGetMeHandler, createPatchMeHandler } from './users/meController';
import {
  createGetGroupHandler,
  createGetGroupCalculationProfileHandler,
  createGetGroupMembersHandler,
  createGetGroupsHandler,
  createDeleteMemberHandler,
  createPatchGroupHandler,
  createPatchMemberHandler,
  createPostArchiveGroupHandler,
  createPostLeaveGroupHandler,
  createPostGroupsHandler,
  createPostInvitationHandler,
  createGetInviteContactsHandler,
} from './groups/groupsController';
import {
  createGetExpensesHandler,
  createGetExpenseHandler,
  createPostExpenseHandler,
  createDeleteExpenseHandler,
  createRestoreExpenseHandler,
  createPatchExpenseHandler,
} from './expenses/expensesController';
import { DeleteExpenseUseCase } from '../../application/expense/DeleteExpenseUseCase';
import { RestoreExpenseUseCase } from '../../application/expense/RestoreExpenseUseCase';
import { UpdateExpenseUseCase } from '../../application/expense/UpdateExpenseUseCase';
import { CreateExpenseUseCase } from '../../application/expense/CreateExpenseUseCase';
import { ListExpensesUseCase } from '../../application/expense/ListExpensesUseCase';
import { GetGroupCalculationProfileUseCase } from '../../application/group/GetGroupCalculationProfileUseCase';
import { GetGroupUseCase } from '../../application/group/GetGroupUseCase';
import { ListInviteContactsUseCase } from '../../application/invitation/ListInviteContactsUseCase';
import { ListGroupMembersUseCase } from '../../application/group/ListGroupMembersUseCase';
import { ChangeMemberRoleUseCase } from '../../application/group/ChangeMemberRoleUseCase';
import { RemoveMemberUseCase } from '../../application/group/RemoveMemberUseCase';
import { ArchiveGroupUseCase } from '../../application/group/ArchiveGroupUseCase';
import { LeaveGroupUseCase } from '../../application/group/LeaveGroupUseCase';
import { UpdateGroupUseCase } from '../../application/group/UpdateGroupUseCase';
import { InviteMemberUseCase } from '../../application/invitation/InviteMemberUseCase';
import { ListMyInvitationsUseCase } from '../../application/invitation/ListMyInvitationsUseCase';
import { AcceptInvitationUseCase } from '../../application/invitation/AcceptInvitationUseCase';
import { DeclineInvitationUseCase } from '../../application/invitation/DeclineInvitationUseCase';
import {
  createGetInvitationsHandler,
  createPostAcceptInvitationHandler,
  createPostDeclineInvitationHandler,
} from './invitations/invitationsController';
import {
  createGetInviteLinkHandler,
  createPostInviteLinkHandler,
  createPostJoinWithInviteLinkHandler,
} from './inviteLinks/inviteLinksController';
import { CreateInviteLinkUseCase } from '../../application/invitation/CreateInviteLinkUseCase';
import { GetInviteLinkUseCase } from '../../application/invitation/GetInviteLinkUseCase';
import { JoinGroupWithInviteLinkUseCase } from '../../application/invitation/JoinGroupWithInviteLinkUseCase';
import { AuthenticationProvider } from '../../domain/auth/AuthenticationProvider';
import { AuditLogWriter } from '../../domain/audit/AuditLogWriter';
import { GetCurrentUserProfileUseCase } from '../../application/user/GetCurrentUserProfileUseCase';
import { UpdateCurrentUserProfileUseCase } from '../../application/user/UpdateCurrentUserProfileUseCase';
import { CreateGroupUseCase } from '../../application/group/CreateGroupUseCase';
import { ListMyGroupsUseCase } from '../../application/group/ListMyGroupsUseCase';
import { GetExpenseUseCase } from '../../application/expense/GetExpenseUseCase';
import { GetGroupBalancesUseCase } from '../../application/balance/GetGroupBalancesUseCase';
import { GetSettlementSuggestionsUseCase } from '../../application/balance/GetSettlementSuggestionsUseCase';
import {
  createGetBalancesHandler,
  createGetSettlementSuggestionsHandler,
} from './balances/balancesController';

export interface AppDependencies {
  authenticationProvider: AuthenticationProvider;
  auditLogWriter: AuditLogWriter;
  getCurrentUserProfileUseCase: GetCurrentUserProfileUseCase;
  updateCurrentUserProfileUseCase: UpdateCurrentUserProfileUseCase;
  createGroupUseCase: CreateGroupUseCase;
  listMyGroupsUseCase: ListMyGroupsUseCase;
  getGroupUseCase: GetGroupUseCase;
  getGroupCalculationProfileUseCase: GetGroupCalculationProfileUseCase;
  listGroupMembersUseCase: ListGroupMembersUseCase;
  listInviteContactsUseCase: ListInviteContactsUseCase;
  changeMemberRoleUseCase: ChangeMemberRoleUseCase;
  removeMemberUseCase: RemoveMemberUseCase;
  leaveGroupUseCase: LeaveGroupUseCase;
  archiveGroupUseCase: ArchiveGroupUseCase;
  updateGroupUseCase: UpdateGroupUseCase;
  inviteMemberUseCase: InviteMemberUseCase;
  listMyInvitationsUseCase: ListMyInvitationsUseCase;
  acceptInvitationUseCase: AcceptInvitationUseCase;
  declineInvitationUseCase: DeclineInvitationUseCase;
  createInviteLinkUseCase: CreateInviteLinkUseCase;
  getInviteLinkUseCase: GetInviteLinkUseCase;
  joinGroupWithInviteLinkUseCase: JoinGroupWithInviteLinkUseCase;
  deleteExpenseUseCase: DeleteExpenseUseCase;
  restoreExpenseUseCase: RestoreExpenseUseCase;
  updateExpenseUseCase: UpdateExpenseUseCase;
  createExpenseUseCase: CreateExpenseUseCase;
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
  /** Rutas de Better Auth (`/api/auth/*`): login con Google, callback, sesión, cierre. */
  authHandler: (request: Request) => Promise<Response>;
  generateRequestId: () => string;
  rateLimiters: RateLimiters;
}

export function createApp(dependencies: AppDependencies): Hono<AppEnv> {
  const app = new Hono<AppEnv>().basePath('/api');

  app.use(requestIdMiddleware(dependencies.generateRequestId));
  app.use('/auth/*', authRoutesRateLimit(dependencies.rateLimiters));
  app.on(['GET', 'POST'], '/auth/*', (c) => dependencies.authHandler(c.req.raw));

  app.use(
    '/v1/*',
    auditTrailMiddleware(dependencies.auditLogWriter, () => new Date()),
  );
  app.use(
    '/v1/*',
    authenticateMiddleware(
      dependencies.authenticationProvider,
      dependencies.rateLimiters.anonymous,
    ),
  );
  app.use('/v1/*', userRateLimit(dependencies.rateLimiters));
  app.get('/v1/me', createGetMeHandler(dependencies.getCurrentUserProfileUseCase));
  app.patch('/v1/me', createPatchMeHandler(dependencies.updateCurrentUserProfileUseCase));
  app.post('/v1/groups', createPostGroupsHandler(dependencies.createGroupUseCase));
  app.get('/v1/groups', createGetGroupsHandler(dependencies.listMyGroupsUseCase));
  app.get('/v1/groups/:groupId', createGetGroupHandler(dependencies.getGroupUseCase));
  app.patch('/v1/groups/:groupId', createPatchGroupHandler(dependencies.updateGroupUseCase));
  app.get(
    '/v1/groups/:groupId/calculation-profile',
    createGetGroupCalculationProfileHandler(dependencies.getGroupCalculationProfileUseCase),
  );
  app.get(
    '/v1/groups/:groupId/members',
    createGetGroupMembersHandler(dependencies.listGroupMembersUseCase),
  );
  app.get(
    '/v1/groups/:groupId/members/contacts',
    createGetInviteContactsHandler(dependencies.listInviteContactsUseCase),
  );
  app.patch(
    '/v1/groups/:groupId/members/:userId',
    createPatchMemberHandler(dependencies.changeMemberRoleUseCase),
  );
  app.delete(
    '/v1/groups/:groupId/members/:userId',
    createDeleteMemberHandler(dependencies.removeMemberUseCase),
  );
  app.post(
    '/v1/groups/:groupId/leave',
    createPostLeaveGroupHandler(dependencies.leaveGroupUseCase),
  );
  app.post(
    '/v1/groups/:groupId/archive',
    createPostArchiveGroupHandler(dependencies.archiveGroupUseCase),
  );
  app.post(
    '/v1/groups/:groupId/members/invitations',
    createPostInvitationHandler(dependencies.inviteMemberUseCase),
  );
  app.get('/v1/categories', getCategoriesHandler);
  app.get('/v1/invitations', createGetInvitationsHandler(dependencies.listMyInvitationsUseCase));
  app.post(
    '/v1/invitations/:invitationId/accept',
    createPostAcceptInvitationHandler(dependencies.acceptInvitationUseCase),
  );
  app.post(
    '/v1/invitations/:invitationId/decline',
    createPostDeclineInvitationHandler(dependencies.declineInvitationUseCase),
  );
  app.post(
    '/v1/groups/:groupId/members/invite-link',
    createPostInviteLinkHandler(dependencies.createInviteLinkUseCase),
  );
  app.get('/v1/invite-links/:code', createGetInviteLinkHandler(dependencies.getInviteLinkUseCase));
  app.post(
    '/v1/invite-links/:code/join',
    createPostJoinWithInviteLinkHandler(dependencies.joinGroupWithInviteLinkUseCase),
  );

  app.post(
    '/v1/groups/:groupId/expenses',
    createPostExpenseHandler(dependencies.createExpenseUseCase),
  );
  app.get(
    '/v1/groups/:groupId/expenses',
    createGetExpensesHandler(dependencies.listExpensesUseCase),
  );
  app.delete(
    '/v1/groups/:groupId/expenses/:expenseId',
    createDeleteExpenseHandler(dependencies.deleteExpenseUseCase),
  );
  app.post(
    '/v1/groups/:groupId/expenses/:expenseId/restore',
    createRestoreExpenseHandler(dependencies.restoreExpenseUseCase),
  );
  app.patch(
    '/v1/groups/:groupId/expenses/:expenseId',
    createPatchExpenseHandler(dependencies.updateExpenseUseCase),
  );
  app.get(
    '/v1/groups/:groupId/expenses/:expenseId',
    createGetExpenseHandler(dependencies.getExpenseUseCase),
  );
  app.get(
    '/v1/groups/:groupId/balances',
    createGetBalancesHandler(dependencies.getGroupBalancesUseCase),
  );

  app.get(
    '/v1/groups/:groupId/settlement-suggestions',
    createGetSettlementSuggestionsHandler(dependencies.getSettlementSuggestionsUseCase),
  );

  app.get(
    '/v1/groups/:groupId/settlements',
    createGetSettlementsHandler(dependencies.listSettlementsUseCase),
  );
  app.post(
    '/v1/groups/:groupId/settlements',
    createPostSettlementHandler(dependencies.createSettlementUseCase),
  );
  app.post(
    '/v1/groups/:groupId/settlements/:settlementId/confirm',
    createPostSettlementTransitionHandler(dependencies.confirmSettlementUseCase),
  );
  app.post(
    '/v1/groups/:groupId/settlements/:settlementId/cancel',
    createPostSettlementTransitionHandler(dependencies.cancelSettlementUseCase),
  );
  app.post(
    '/v1/groups/:groupId/settlements/:settlementId/reject',
    createPostSettlementTransitionHandler(dependencies.rejectSettlementUseCase),
  );
  app.post(
    '/v1/groups/:groupId/settlements/:settlementId/void',
    createPostSettlementTransitionHandler(dependencies.voidSettlementUseCase),
  );

  app.notFound((c) =>
    c.json(
      errorEnvelope('NOT_FOUND', 'Recurso no encontrado.', c.get('requestId') ?? 'unknown'),
      404,
    ),
  );
  app.onError(handleError);
  return app;
}
