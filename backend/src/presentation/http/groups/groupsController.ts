import { Handler } from 'hono';
import { AppEnv } from '../AppEnv';
import { CreateGroupUseCase } from '../../../application/group/CreateGroupUseCase';
import { ListMyGroupsUseCase } from '../../../application/group/ListMyGroupsUseCase';
import { GetGroupCalculationProfileUseCase } from '../../../application/group/GetGroupCalculationProfileUseCase';
import { GetGroupUseCase } from '../../../application/group/GetGroupUseCase';
import { ListGroupMembersUseCase } from '../../../application/group/ListGroupMembersUseCase';
import { ChangeMemberRoleUseCase } from '../../../application/group/ChangeMemberRoleUseCase';
import { RemoveMemberUseCase } from '../../../application/group/RemoveMemberUseCase';
import { ArchiveGroupUseCase } from '../../../application/group/ArchiveGroupUseCase';
import { LeaveGroupUseCase } from '../../../application/group/LeaveGroupUseCase';
import { UpdateGroupUseCase } from '../../../application/group/UpdateGroupUseCase';
import { ListInviteContactsUseCase } from '../../../application/invitation/ListInviteContactsUseCase';
import { InviteMemberUseCase } from '../../../application/invitation/InviteMemberUseCase';
import { readJsonBody } from '../readJsonBody';
import { successEnvelope } from '../responseEnvelope';

export function createPostGroupsHandler(useCase: CreateGroupUseCase): Handler<AppEnv> {
  return async (c) => {
    const group = await useCase.execute({
      actor: c.get('actor'),
      input: await readJsonBody(c),
      idempotencyKey: c.req.header('idempotency-key'),
    });
    return c.json(successEnvelope(group, c.get('requestId')), 201);
  };
}

export function createGetGroupHandler(
  useCase: GetGroupUseCase,
): Handler<AppEnv, '/v1/groups/:groupId'> {
  return async (c) => {
    const group = await useCase.execute({ actor: c.get('actor'), groupId: c.req.param('groupId') });
    return c.json(successEnvelope(group, c.get('requestId')), 200);
  };
}

export function createGetGroupCalculationProfileHandler(
  useCase: GetGroupCalculationProfileUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/calculation-profile'> {
  return async (c) => {
    const profile = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
    });
    return c.json(successEnvelope(profile, c.get('requestId')), 200);
  };
}

export function createPatchGroupHandler(
  useCase: UpdateGroupUseCase,
): Handler<AppEnv, '/v1/groups/:groupId'> {
  return async (c) => {
    const group = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
      input: await readJsonBody(c),
    });
    return c.json(successEnvelope(group, c.get('requestId')), 200);
  };
}

export function createGetGroupMembersHandler(
  useCase: ListGroupMembersUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/members'> {
  return async (c) => {
    const members = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
    });
    return c.json(successEnvelope(members, c.get('requestId')), 200);
  };
}

export function createGetInviteContactsHandler(
  useCase: ListInviteContactsUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/members/contacts'> {
  return async (c) => {
    const contacts = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
    });
    return c.json(successEnvelope(contacts, c.get('requestId')), 200);
  };
}

export function createPatchMemberHandler(
  useCase: ChangeMemberRoleUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/members/:userId'> {
  return async (c) => {
    const member = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
      userId: c.req.param('userId'),
      input: await readJsonBody(c),
    });
    return c.json(successEnvelope(member, c.get('requestId')), 200);
  };
}

export function createDeleteMemberHandler(
  useCase: RemoveMemberUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/members/:userId'> {
  return async (c) => {
    const member = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
      userId: c.req.param('userId'),
    });
    return c.json(successEnvelope(member, c.get('requestId')), 200);
  };
}

export function createPostLeaveGroupHandler(
  useCase: LeaveGroupUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/leave'> {
  return async (c) => {
    const member = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
    });
    return c.json(successEnvelope(member, c.get('requestId')), 200);
  };
}

export function createPostArchiveGroupHandler(
  useCase: ArchiveGroupUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/archive'> {
  return async (c) => {
    const group = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
      requestId: c.get('requestId'),
    });
    return c.json(successEnvelope(group, c.get('requestId')), 200);
  };
}

export function createPostInvitationHandler(
  useCase: InviteMemberUseCase,
): Handler<AppEnv, '/v1/groups/:groupId/members/invitations'> {
  return async (c) => {
    const invitation = await useCase.execute({
      actor: c.get('actor'),
      groupId: c.req.param('groupId'),
      input: await readJsonBody(c),
    });
    return c.json(successEnvelope(invitation, c.get('requestId')), 201);
  };
}

export function createGetGroupsHandler(useCase: ListMyGroupsUseCase): Handler<AppEnv> {
  return async (c) => {
    const groups = await useCase.execute({ actor: c.get('actor') });
    return c.json(successEnvelope(groups, c.get('requestId')), 200);
  };
}
