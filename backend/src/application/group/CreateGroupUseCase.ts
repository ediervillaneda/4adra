import { AuthenticatedActor } from '../../domain/auth/AuthenticatedActor';
import { IdempotencyConflictException } from '../../domain/expense/errors';
import { GroupNotFoundException } from '../../domain/group/errors';
import { validateIdempotencyKey } from '../expense/expenseRequest';
import { Group } from '../../domain/group/Group';
import { GroupId } from '../../domain/group/GroupId';
import { GroupRepository } from '../../domain/group/GroupRepository';
import { validateNewGroup } from '../../domain/group/NewGroup';
import { UserRepository } from '../../domain/user/UserRepository';
import { ensureActiveUserProfile } from '../user/ensureActiveUserProfile';
import { GroupSummaryView } from './GroupSummaryView';
import { toGroupSummaryView } from './toGroupSummaryView';

export interface CreateGroupCommand {
  actor: AuthenticatedActor;
  /** Carga no confiable (cuerpo JSON); se valida con validateNewGroup. */
  input: unknown;
  /** Encabezado Idempotency-Key. Opcional: una PWA sin actualizar no lo envía. */
  idempotencyKey?: string | undefined;
}

/** Crea un grupo y deja a quien lo crea como su Owner (docs/api/Groups.md). */
export class CreateGroupUseCase {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly userRepository: UserRepository,
    private readonly generateId: () => string,
    private readonly now: () => Date,
  ) {}

  async execute(command: CreateGroupCommand): Promise<GroupSummaryView> {
    const data = validateNewGroup(command.input);
    const request =
      command.idempotencyKey === undefined
        ? undefined
        : {
            key: validateIdempotencyKey(command.idempotencyKey),
            fingerprint: JSON.stringify([data.name, data.description, data.defaultCurrency]),
          };
    const now = this.now();
    const creator = await ensureActiveUserProfile(this.userRepository, command.actor, now);

    const group = Group.create(GroupId.fromString(this.generateId()), data, creator.id, now);
    const result = await this.groupRepository.createWithOwner(group, request);
    if (result.status === 'CREATED') {
      return toGroupSummaryView({ group, role: 'OWNER' });
    }
    if (result.fingerprint !== request?.fingerprint) {
      throw new IdempotencyConflictException();
    }
    const previous = await this.groupRepository.findForMember(result.groupId, creator.id);
    if (!previous) {
      throw new GroupNotFoundException();
    }
    return toGroupSummaryView(previous);
  }
}
