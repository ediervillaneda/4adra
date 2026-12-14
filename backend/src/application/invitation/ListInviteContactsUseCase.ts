import { AllowedEmailRepository } from '../../domain/access/AllowedEmailRepository';
import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { GroupId } from '../../domain/group/GroupId';
import { GroupRepository } from '../../domain/group/GroupRepository';
import { ROLES_THAT_INVITE } from '../../domain/group/MemberRole';
import { findGroupWhereActorHasRole } from '../group/findGroupWhereActorHasRole';

/** Persona sugerida al invitar (components/schemas/InviteContact en openapi.yaml). */
export interface InviteContactView {
  displayName: string;
  email: string;
}

const spanishNames = new Intl.Collator('es', { sensitivity: 'base' });

/**
 * Personas de los otros grupos del actor que se pueden invitar a este (ADR-021). Solo para quien puede
 * invitar; excluye a los miembros actuales y a los correos fuera de la lista de acceso.
 */
export class ListInviteContactsUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly allowedEmailRepository: AllowedEmailRepository,
  ) {}

  async execute(command: {
    actor: AuthenticatedActor;
    groupId: string;
  }): Promise<InviteContactView[]> {
    const groupId = GroupId.fromString(command.groupId);
    await findGroupWhereActorHasRole(
      this.groupRepository,
      groupId,
      command.actor.userId,
      ROLES_THAT_INVITE,
    );
    const contacts = await this.groupRepository.listContacts(command.actor.userId, groupId);
    const allowed = await Promise.all(
      contacts.map((contact) => this.allowedEmailRepository.isAllowed(contact.email)),
    );
    return contacts
      .filter((_, index) => allowed[index])
      .map((contact) => ({ displayName: contact.displayName, email: contact.email.toString() }))
      .sort(
        (left, right) =>
          spanishNames.compare(left.displayName, right.displayName) ||
          left.email.localeCompare(right.email),
      );
  }
}
