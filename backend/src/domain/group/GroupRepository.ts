import { BalanceRevision } from '../balance/BalanceRevision';
import { Group } from './Group';
import { GroupId } from './GroupId';
import { GroupDetails } from './GroupDetails';
import { MemberRole } from './MemberRole';
import { Email } from '../user/Email';
import { UserId } from '../user/UserId';

/** Un grupo visto por uno de sus miembros activos, con el rol que tiene en él. */
export interface MemberGroup {
  group: Group;
  role: MemberRole;
}

/** Un miembro de un grupo, con los datos públicos de su perfil (sin correo). */
export interface GroupMember {
  userId: UserId;
  displayName: string;
  photoUrl: string | null;
  role: MemberRole;
  /** `REMOVED` solo en el resultado de removerlo; las listas traen miembros activos. */
  status: 'ACTIVE' | 'REMOVED';
  joinedAt: Date;
}

/** Alguien con quien el usuario comparte algún grupo. */
export interface Contact {
  displayName: string;
  email: Email;
}

/** La membresía de un usuario en un grupo. */
export interface GroupMembership {
  role: MemberRole;
  joinedAt: Date;
}

/** Resultado de cambiar un rol: el miembro con su rol nuevo, o por qué no cambió nada. */
export type RoleChangeResult =
  | { status: 'CHANGED'; member: GroupMember }
  | { status: 'PERMISSION_DENIED' }
  | { status: 'MEMBER_NOT_FOUND' }
  | { status: 'LAST_OWNER' };

/** Resultado de remover a un miembro: el miembro tal como quedó, o por qué no cambió nada. */
export type MemberRemovalResult =
  | { status: 'REMOVED'; member: GroupMember }
  | { status: 'PERMISSION_DENIED' }
  | { status: 'MEMBER_NOT_FOUND' }
  | { status: 'STALE_BALANCE' };

/** Resultado de que el actor salga del grupo: su membresía tal como quedó, o por qué no salió. */
export type LeaveGroupResult =
  | { status: 'LEFT'; member: GroupMember }
  | { status: 'LAST_OWNER' }
  | { status: 'NOT_MEMBER' }
  | { status: 'STALE_BALANCE' };

/** Resultado de editar un grupo: el grupo como quedó (visto por el actor), o por qué no cambió. */
export type GroupUpdateResult =
  | { status: 'UPDATED'; memberGroup: MemberGroup }
  | { status: 'PERMISSION_DENIED' }
  | { status: 'NOT_MEMBER' };

/** Resultado de archivar: el grupo archivado (visto por el actor), o por qué no se archivó. */
export type GroupArchiveResult =
  | { status: 'ARCHIVED'; memberGroup: MemberGroup }
  | { status: 'PERMISSION_DENIED' }
  | { status: 'NOT_MEMBER' }
  | { status: 'STALE_BALANCE' };

/** Identidad de un pedido de creación, para reconocer un reintento. */
export interface GroupCreationRequest {
  key: string;
  fingerprint: string;
}

/** `EXISTING`: esa clave ya creó un grupo; `fingerprint` es el contenido de aquel pedido. */
export type GroupCreationResult =
  { status: 'CREATED' } | { status: 'EXISTING'; groupId: GroupId; fingerprint: string };

export interface GroupRepository {
  /** Guarda el grupo y la membresía OWNER de su creador en una sola operación atómica. */
  createWithOwner(group: Group, request?: GroupCreationRequest): Promise<GroupCreationResult>;
  /**
   * El actor (Owner o Administrator activo) cambia nombre y descripción del grupo: sube la versión en
   * uno y actualiza `updatedAt`. El permiso se vuelve a evaluar en la misma escritura.
   */
  updateDetails(
    groupId: GroupId,
    actorId: UserId,
    details: GroupDetails,
    at: Date,
  ): Promise<GroupUpdateResult>;
  /**
   * El actor (Owner activo) archiva el grupo: sube la versión en uno y actualiza `updatedAt`. Si ya
   * estaba archivado, lo devuelve igual. La escritura comprueba el permiso y la revisión del balance, y cancela (con auditoría) los pagos
   * pendientes: en un grupo archivado ya no se podrían resolver.
   */
  archive(
    groupId: GroupId,
    actorId: UserId,
    at: Date,
    revision: BalanceRevision,
    requestId: string,
  ): Promise<GroupArchiveResult>;
  /** El grupo, sin importar quién lo pide; si no existe, `null`. */
  findById(groupId: GroupId): Promise<Group | null>;
  /** Grupos donde el usuario tiene una membresía activa. */
  listForMember(userId: UserId): Promise<MemberGroup[]>;
  /** El grupo, solo si el usuario tiene en él una membresía activa; si no, `null`. */
  findForMember(groupId: GroupId, userId: UserId): Promise<MemberGroup | null>;
  /** Miembros activos del grupo, sin orden garantizado. */
  listActiveMembers(groupId: GroupId): Promise<GroupMember[]>;
  /**
   * Usuarios habilitados que comparten con `userId` algún grupo (ambos con membresía activa) y no son
   * miembros activos de `excludedGroupId`. Sin repetidos, sin el propio usuario y sin orden garantizado.
   */
  listContacts(userId: UserId, excludedGroupId: GroupId): Promise<Contact[]>;
  /** Si el correo es de un miembro activo del grupo. */
  hasActiveMemberWithEmail(groupId: GroupId, email: Email): Promise<boolean>;
  /**
   * Suma al usuario con ese rol, salvo que ya sea miembro activo (entonces no la toca), y devuelve
   * la membresía que queda. Una membresía REMOVED se reactiva con ese rol y una fecha de ingreso nueva.
   */
  addMemberIfAbsent(
    groupId: GroupId,
    userId: UserId,
    role: MemberRole,
    at: Date,
  ): Promise<GroupMembership>;
  /**
   * El actor (Owner activo) cambia el rol de un miembro activo, salvo que el grupo quede sin Owner
   * activo. Ambas condiciones se evalúan en la misma escritura, para que cambios simultáneos no las burlen.
   */
  changeMemberRole(
    groupId: GroupId,
    actorId: UserId,
    userId: UserId,
    role: MemberRole,
    at: Date,
  ): Promise<RoleChangeResult>;
  /**
   * El actor remueve a un miembro activo (la membresía pasa a REMOVED, nunca se borra). El permiso
   * del actor (`canRemove`), el estado del grupo y la revisión del balance se verifican en la escritura.
   */
  removeMember(
    groupId: GroupId,
    actorId: UserId,
    userId: UserId,
    at: Date,
    revision: BalanceRevision,
  ): Promise<MemberRemovalResult>;
  /**
   * El usuario sale del grupo (su membresía pasa a REMOVED, nunca se borra), salvo que sea el único
   * Owner activo. Esa condición, el estado del grupo y la revisión del balance se verifican en la escritura.
   */
  leaveGroup(
    groupId: GroupId,
    userId: UserId,
    at: Date,
    revision: BalanceRevision,
  ): Promise<LeaveGroupResult>;
}
