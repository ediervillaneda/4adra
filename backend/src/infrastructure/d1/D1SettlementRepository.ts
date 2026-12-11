import { GroupId } from '../../domain/group/GroupId';
import { Money } from '../../domain/money/Money';
import { Settlement } from '../../domain/settlement/Settlement';
import {
  SettlementMutation,
  SettlementRepository,
} from '../../domain/settlement/SettlementRepository';
import { UserId } from '../../domain/user/UserId';

const SETTLEMENT_OPERATIONS = {
  PENDING: 'SettlementCreated',
  CONFIRMED: 'SettlementConfirmed',
  CANCELLED: 'SettlementCancelled',
  REJECTED: 'SettlementRejected',
} satisfies Record<Settlement['status'], string>;

interface SettlementRow {
  id: string;
  group_id: string;
  from_user: string;
  to_user: string;
  amount: string;
  currency: string;
  note: string | null;
  status: Settlement['status'];
  version: number;
  created_at: string;
  confirmed_at: string | null;
}

export class D1SettlementRepository implements SettlementRepository {
  constructor(private readonly database: D1Database) {}

  async list(groupId: GroupId): Promise<Settlement[]> {
    const { results } = await this.database
      .prepare('SELECT * FROM settlements WHERE group_id = ? ORDER BY created_at DESC, id ASC')
      .bind(groupId.toString())
      .all<SettlementRow>();
    return results.map((row) => ({
      id: row.id,
      groupId,
      fromUser: UserId.fromString(row.from_user),
      toUser: UserId.fromString(row.to_user),
      amount: Money.parse(row.amount, row.currency),
      note: row.note,
      status: row.status,
      version: row.version,
      createdAt: row.created_at,
      confirmedAt: row.confirmed_at,
    }));
  }

  findMutation(
    actorId: UserId,
    key: string,
  ): Promise<{ fingerprint: string; settlementId: string } | null> {
    return this.database
      .prepare(
        'SELECT fingerprint, settlement_id AS settlementId FROM settlement_mutations WHERE actor_id = ? AND idempotency_key = ?',
      )
      .bind(actorId.toString(), key)
      .first<{ fingerprint: string; settlementId: string }>();
  }

  async save(mutation: SettlementMutation): Promise<boolean> {
    const { id, settlement, actorId, actorRole, debtorIsActive, key, fingerprint, requestId } =
      mutation;
    const groupId = settlement.groupId.toString();
    const from = settlement.fromUser.toString();
    const to = settlement.toUser.toString();
    const creating = settlement.status === 'PENDING';
    const validatesAllowance = creating || settlement.status === 'CONFIRMED';
    // Las versiones de gastos incluyen edición, eliminación y restauración. Las liquidaciones
    // confirmadas son inmutables. Comparar ambas listas bajo el bloqueo de escritura evita aplicar
    // una validación de saldo anterior a otra mutación financiera.
    const reserve = this.database
      .prepare(
        `INSERT INTO settlement_mutations (id, actor_id, idempotency_key, fingerprint, settlement_id)
       SELECT ?, ?, ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM groups WHERE id = ? AND status = 'ACTIVE')
         AND EXISTS (SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?
                     AND status = 'ACTIVE' AND role = ?)
         AND EXISTS (SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?
                     AND status = 'ACTIVE') = ?
         AND (? = 0 OR ((SELECT json_group_array(json_array(id, version))
              FROM (SELECT id, version FROM expenses WHERE group_id = ? AND status = 'ACTIVE' ORDER BY id)) = ?
         AND (SELECT json_group_array(id)
              FROM (SELECT id FROM settlements WHERE group_id = ? AND status = 'CONFIRMED' ORDER BY id)) = ?))
         AND (? = 0 OR EXISTS (SELECT 1 FROM settlements WHERE group_id = ? AND id = ?
                               AND status = 'PENDING' AND version = ?))
       ON CONFLICT (actor_id, idempotency_key) DO NOTHING`,
      )
      .bind(
        id,
        actorId.toString(),
        key,
        fingerprint,
        settlement.id,
        groupId,
        groupId,
        actorId.toString(),
        actorRole,
        groupId,
        from,
        Number(debtorIsActive),
        Number(validatesAllowance),
        groupId,
        JSON.stringify(mutation.expenses),
        groupId,
        JSON.stringify(mutation.confirmedSettlements),
        Number(!creating),
        groupId,
        settlement.id,
        settlement.version - 1,
      );
    const write = !creating
      ? this.database
          .prepare(
            `UPDATE settlements SET status = ?, version = ?, confirmed_at = ?
           WHERE id = ? AND EXISTS (SELECT 1 FROM settlement_mutations WHERE id = ?)`,
          )
          .bind(settlement.status, settlement.version, settlement.confirmedAt, settlement.id, id)
      : this.database
          .prepare(
            `INSERT INTO settlements (id, group_id, from_user, to_user, amount, currency, note, status, version, created_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, 'PENDING', 1, ?
           WHERE EXISTS (SELECT 1 FROM settlement_mutations WHERE id = ?)`,
          )
          .bind(
            settlement.id,
            groupId,
            from,
            to,
            settlement.amount.toString(),
            settlement.amount.currency,
            settlement.note,
            settlement.createdAt,
            id,
          );
    const newValues = {
      groupId,
      fromUser: from,
      toUser: to,
      amount: settlement.amount.toString(),
      currency: settlement.amount.currency,
      note: settlement.note,
      status: settlement.status,
      resourceVersion: settlement.version,
      createdAt: settlement.createdAt,
      confirmedAt: settlement.confirmedAt,
    };
    const previousValues = !creating
      ? JSON.stringify({
          ...newValues,
          status: 'PENDING',
          resourceVersion: settlement.version - 1,
          confirmedAt: null,
        })
      : null;
    const audit = this.database
      .prepare(
        `INSERT INTO audit_logs (id, actor_id, entity, entity_id, operation, request_id, occurred_at, previous_values, new_values)
       SELECT ?, ?, 'Settlement', ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM settlement_mutations WHERE id = ?)`,
      )
      .bind(
        id,
        actorId.toString(),
        settlement.id,
        SETTLEMENT_OPERATIONS[settlement.status],
        requestId,
        mutation.occurredAt,
        previousValues,
        JSON.stringify(newValues),
        id,
      );
    const [result] = await this.database.batch([reserve, write, audit]);
    return result?.meta.changes === 1;
  }
}
