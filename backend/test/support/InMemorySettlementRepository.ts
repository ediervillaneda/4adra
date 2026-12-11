import { GroupId } from '../../src/domain/group/GroupId';
import { Settlement } from '../../src/domain/settlement/Settlement';
import {
  SettlementMutation,
  SettlementRepository,
} from '../../src/domain/settlement/SettlementRepository';
import { UserId } from '../../src/domain/user/UserId';

export class InMemorySettlementRepository implements SettlementRepository {
  readonly payments = new Map<string, Settlement>();
  readonly mutations = new Map<string, SettlementMutation>();

  list(groupId: GroupId): Promise<Settlement[]> {
    return Promise.resolve(
      [...this.payments.values()].filter(
        (payment) => payment.groupId.toString() === groupId.toString(),
      ),
    );
  }

  findMutation(actorId: UserId, key: string): ReturnType<SettlementRepository['findMutation']> {
    const mutation = this.mutations.get(JSON.stringify([actorId.toString(), key]));
    return Promise.resolve(
      mutation ? { fingerprint: mutation.fingerprint, settlementId: mutation.settlement.id } : null,
    );
  }

  save(mutation: SettlementMutation): Promise<boolean> {
    const key = JSON.stringify([mutation.actorId.toString(), mutation.key]);
    if (this.mutations.has(key)) return Promise.resolve(false);
    this.payments.set(mutation.settlement.id, mutation.settlement);
    this.mutations.set(key, mutation);
    return Promise.resolve(true);
  }
}
