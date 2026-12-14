import { Expense, ExpenseStatus, SplitType } from '../../domain/expense/Expense';
import { Percentage } from '../../domain/expense/Percentage';
import { ExpenseId } from '../../domain/expense/ExpenseId';
import {
  ExpenseCreationResult,
  ExpenseStatusChange,
  ExpenseRepository,
  ExpenseRevision,
  ExpenseRevisionKey,
} from '../../domain/expense/ExpenseRepository';
import { GroupId } from '../../domain/group/GroupId';
import { MemberRole, ROLES_THAT_WRITE_EXPENSES } from '../../domain/group/MemberRole';
import { Money } from '../../domain/money/Money';
import { UserId } from '../../domain/user/UserId';
import { fromIsoDate, toIsoDate } from './isoDate';

/** Una fila por parte del reparto, con los datos de su gasto repetidos. */
interface ExpenseShareRow {
  id: string;
  group_id: string;
  title: string;
  description: string | null;
  category_id: string | null;
  paid_by: string;
  currency: string;
  exchange_rate: string;
  original_amount: string;
  split_type: SplitType;
  calculation_profile_id: string;
  calculation_profile_version: number;
  expense_date: string;
  expense_time: string | null;
  status: ExpenseStatus;
  version: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  share_user_id: string;
  share_amount: string;
  share_percentage: string | null;
  share_count: number | null;
}

const SELECT_EXPENSE_SHARES = `SELECT e.*, s.user_id AS share_user_id, s.amount AS share_amount,
  s.percentage AS share_percentage, s.shares AS share_count
  FROM expenses e JOIN expense_splits s ON s.expense_id = e.id`;

/** El gasto `e` tal como está guardado, con sus repartos: los valores que anota la auditoría. */
const AUDIT_SNAPSHOT = `json_object(
  'groupId', e.group_id, 'title', e.title, 'description', e.description,
  'categoryId', e.category_id, 'paidBy', e.paid_by, 'amount', e.converted_amount,
  'currency', e.currency, 'expenseDate', e.expense_date, 'expenseTime', e.expense_time,
  'splitType', e.split_type, 'status', e.status, 'resourceVersion', e.version,
  'splits', (SELECT json_group_array(json_object(
    'userId', s.user_id, 'amount', s.amount, 'percentage', s.percentage, 'shares', s.shares
  )) FROM expense_splits s WHERE s.expense_id = e.id))`;

const INSERT_AUDIT = `INSERT INTO audit_logs (id, actor_id, entity, entity_id, operation, request_id,
  occurred_at, previous_values, new_values)`;

export class D1ExpenseRepository implements ExpenseRepository {
  constructor(private readonly database: D1Database) {}

  softDelete(change: ExpenseStatusChange): Promise<boolean> {
    return this.changeStatus(change, 'ACTIVE', 'DELETED');
  }

  restore(change: ExpenseStatusChange): Promise<boolean> {
    return this.changeStatus(change, 'DELETED', 'ACTIVE');
  }

  private async changeStatus(
    { groupId, expenseId, actorId, version, at, requestId }: ExpenseStatusChange,
    previousStatus: ExpenseStatus,
    nextStatus: ExpenseStatus,
  ): Promise<boolean> {
    // La auditoría y el cambio comparten condiciones: dentro del batch se cumplen para ambos o no.
    const allowed = `e.id = ? AND e.group_id = ? AND e.status = ? AND e.version = ?
      AND EXISTS (SELECT 1 FROM groups g WHERE g.id = e.group_id AND g.status = 'ACTIVE')
      AND EXISTS (
        SELECT 1 FROM group_members m
        WHERE m.group_id = e.group_id AND m.user_id = ? AND m.status = 'ACTIVE'
          AND m.role IN (SELECT value FROM json_each(?))
      )`;
    const conditions = [
      expenseId.toString(),
      groupId.toString(),
      previousStatus,
      version,
      actorId.toString(),
      JSON.stringify(ROLES_THAT_WRITE_EXPENSES),
    ];
    const [, update] = await this.database.batch([
      this.database
        .prepare(
          `${INSERT_AUDIT}
           SELECT ?, ?, 'Expense', e.id, ?, ?, ?, ${AUDIT_SNAPSHOT},
             json_set(${AUDIT_SNAPSHOT}, '$.status', ?, '$.resourceVersion', e.version + 1)
           FROM expenses e WHERE ${allowed}`,
        )
        .bind(
          crypto.randomUUID(),
          actorId.toString(),
          nextStatus === 'DELETED' ? 'ExpenseDeleted' : 'ExpenseRestored',
          requestId,
          toIsoDate(at),
          nextStatus,
          ...conditions,
        ),
      this.database
        .prepare(
          `UPDATE expenses AS e SET status = ?, version = version + 1, updated_at = ?
           WHERE ${allowed}`,
        )
        .bind(nextStatus, toIsoDate(at), ...conditions),
    ]);
    return update?.meta.changes === 1;
  }

  async findStatus(groupId: GroupId, expenseId: ExpenseId): Promise<ExpenseStatus | null> {
    return this.database
      .prepare('SELECT status FROM expenses WHERE id = ? AND group_id = ?')
      .bind(expenseId.toString(), groupId.toString())
      .first<ExpenseStatus>('status');
  }

  async createIdempotent(
    expense: Expense,
    idempotencyKey: string,
    fingerprint: string,
    requestId: string,
  ): Promise<ExpenseCreationResult> {
    const id = expense.id.toString();
    const amount = expense.amount.toString();
    const group = expense.groupId.toString();
    const author = expense.createdBy.toString();
    // El permiso, el gasto, sus partes y la clave se comprueban en un solo batch atómico.
    const results = await this.database.batch([
      this.database
        .prepare(
          `INSERT INTO expenses (id, group_id, title, description, paid_by, currency, exchange_rate,
             original_amount, converted_amount, split_type, calculation_profile_id,
             calculation_profile_version, expense_date, expense_time, status, version, created_by,
             created_at, updated_at, idempotency_key, request_fingerprint, category_id)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
           WHERE EXISTS (
             SELECT 1 FROM groups g JOIN group_members m ON m.group_id = g.id
             WHERE g.id = ? AND g.status = 'ACTIVE' AND m.user_id = ? AND m.status = 'ACTIVE'
               AND m.role IN (SELECT value FROM json_each(?))
           )
           AND NOT EXISTS (
             SELECT 1 FROM json_each(?) people
             WHERE NOT EXISTS (
               SELECT 1 FROM group_members
               WHERE group_id = ? AND user_id = people.value AND status = 'ACTIVE'
             )
           )
           ON CONFLICT (created_by, idempotency_key) DO NOTHING`,
        )
        .bind(
          id,
          expense.groupId.toString(),
          expense.title,
          expense.description,
          expense.paidBy.toString(),
          expense.amount.currency,
          expense.exchangeRate,
          amount,
          amount,
          expense.splitType,
          expense.calculationProfile.id,
          expense.calculationProfile.version,
          toIsoDate(expense.expenseDate),
          expense.expenseTime,
          expense.status,
          expense.version,
          expense.createdBy.toString(),
          toIsoDate(expense.createdAt),
          toIsoDate(expense.updatedAt),
          idempotencyKey,
          fingerprint,
          expense.categoryId,
          group,
          author,
          JSON.stringify(ROLES_THAT_WRITE_EXPENSES),
          JSON.stringify(
            [expense.paidBy, ...expense.shares.map(({ userId }) => userId)].map(String),
          ),
          group,
        ),
      ...expense.shares.map((share) =>
        this.database
          .prepare(
            `INSERT INTO expense_splits (expense_id, user_id, amount, percentage, shares)
             SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM expenses WHERE id = ?)`,
          )
          .bind(
            id,
            share.userId.toString(),
            share.amount.toString(),
            share.percentage?.toString() ?? null,
            share.shares ?? null,
            id,
          ),
      ),
      // Solo si este intento insertó el gasto: su id es nuevo.
      this.database
        .prepare(
          `${INSERT_AUDIT}
           SELECT ?, ?, 'Expense', e.id, 'ExpenseCreated', ?, ?, NULL, ${AUDIT_SNAPSHOT}
           FROM expenses e WHERE e.id = ?`,
        )
        .bind(crypto.randomUUID(), author, requestId, toIsoDate(expense.createdAt), id),
      this.database
        .prepare(
          'SELECT id, request_fingerprint FROM expenses WHERE created_by = ? AND idempotency_key = ?',
        )
        .bind(author, idempotencyKey),
      this.database
        .prepare(
          `SELECT g.status, m.role FROM groups g JOIN group_members m ON m.group_id = g.id
           WHERE g.id = ? AND m.user_id = ? AND m.status = 'ACTIVE'`,
        )
        .bind(group, author),
    ]);
    const stored = results.at(-2)?.results[0] as
      { id: string; request_fingerprint: string } | undefined;
    // Una clave ya guardada conserva la respuesta de reintento aunque haya cambiado el permiso.
    if (!stored) {
      const membership = results.at(-1)?.results[0] as
        { status: 'ACTIVE' | 'ARCHIVED'; role: MemberRole } | undefined;
      if (!membership) {
        return { status: 'GROUP_NOT_FOUND' };
      }
      if (membership.status === 'ARCHIVED') {
        return { status: 'GROUP_ARCHIVED' };
      }
      if (!ROLES_THAT_WRITE_EXPENSES.includes(membership.role)) {
        return { status: 'PERMISSION_DENIED' };
      }
      return { status: 'MEMBER_NOT_ACTIVE' };
    }
    if (stored.id === id) {
      return { status: 'CREATED', expense };
    }
    if (stored.request_fingerprint !== fingerprint) {
      return { status: 'IDEMPOTENCY_CONFLICT' };
    }
    const [previous] = await this.selectExpenses('WHERE e.id = ?', [stored.id]);
    return { status: 'REPLAYED', expense: previous as Expense };
  }

  findRevisionKey(actorId: UserId, key: string): Promise<ExpenseRevisionKey | null> {
    return this.database
      .prepare(
        `SELECT expense_id AS expenseId, request_fingerprint AS fingerprint
         FROM expense_revisions WHERE actor_id = ? AND idempotency_key = ?`,
      )
      .bind(actorId.toString(), key)
      .first<ExpenseRevisionKey>();
  }

  async revise({
    id,
    expense,
    actorId,
    idempotencyKey,
    fingerprint,
    addedPeople,
    requestId,
  }: ExpenseRevision): Promise<boolean> {
    const expenseId = expense.id.toString();
    const groupId = expense.groupId.toString();
    const previousVersion = expense.version - 1;
    const updatedAt = toIsoDate(expense.updatedAt);
    const amount = expense.amount.toString();
    // La revisión solo se inserta si la versión sigue vigente y la clave está libre.
    // También comprueba que sigan vigentes el permiso del actor y las nuevas membresías.
    // Su identificador vincula el UPDATE y los repartos a este intento dentro del mismo batch.
    const [, , update] = await this.database.batch([
      this.database
        .prepare(
          `INSERT INTO expense_revisions (
             id, expense_id, actor_id, edited_at, replaced_version, idempotency_key,
             request_fingerprint, previous_expense, previous_splits
           )
           SELECT ?, e.id, ?, ?, e.version, ?, ?,
             json_object(
               'id', e.id, 'group_id', e.group_id, 'title', e.title, 'description', e.description, 'category_id', e.category_id,
               'paid_by', e.paid_by, 'currency', e.currency, 'exchange_rate', e.exchange_rate,
               'original_amount', e.original_amount, 'converted_amount', e.converted_amount,
               'split_type', e.split_type, 'calculation_profile_id', e.calculation_profile_id,
               'calculation_profile_version', e.calculation_profile_version,
               'expense_date', e.expense_date, 'expense_time', e.expense_time, 'status', e.status, 'version', e.version,
               'created_by', e.created_by, 'created_at', e.created_at, 'updated_at', e.updated_at,
               'idempotency_key', e.idempotency_key, 'request_fingerprint', e.request_fingerprint
             ),
             (SELECT json_group_array(json_object(
                'user_id', s.user_id, 'amount', s.amount, 'percentage', s.percentage, 'shares', s.shares
              )) FROM expense_splits s WHERE s.expense_id = e.id)
           FROM expenses e
           WHERE e.id = ? AND e.group_id = ? AND e.status = 'ACTIVE' AND e.version = ?
             AND EXISTS (SELECT 1 FROM groups g WHERE g.id = e.group_id AND g.status = 'ACTIVE')
             AND EXISTS (
               SELECT 1 FROM group_members m
               WHERE m.group_id = e.group_id AND m.user_id = ? AND m.status = 'ACTIVE'
                 AND m.role IN (SELECT value FROM json_each(?))
             )
             AND NOT EXISTS (
               SELECT 1 FROM json_each(?) AS added
               WHERE NOT EXISTS (
                 SELECT 1 FROM group_members m
                 WHERE m.group_id = e.group_id AND m.user_id = added.value AND m.status = 'ACTIVE'
               )
             )
           ON CONFLICT (actor_id, idempotency_key) DO NOTHING`,
        )
        .bind(
          id,
          actorId.toString(),
          updatedAt,
          idempotencyKey,
          fingerprint,
          expenseId,
          groupId,
          previousVersion,
          actorId.toString(),
          JSON.stringify(ROLES_THAT_WRITE_EXPENSES),
          JSON.stringify(addedPeople.map((userId) => userId.toString())),
        ),
      // Antes del UPDATE, para leer los valores que se reemplazan.
      this.database
        .prepare(
          `${INSERT_AUDIT}
           SELECT ?, ?, 'Expense', e.id, 'ExpenseUpdated', ?, ?, ${AUDIT_SNAPSHOT}, ?
           FROM expenses e WHERE e.id = ?
             AND EXISTS (SELECT 1 FROM expense_revisions WHERE id = ?)`,
        )
        .bind(
          crypto.randomUUID(),
          actorId.toString(),
          requestId,
          updatedAt,
          JSON.stringify(auditValues(expense)),
          expenseId,
          id,
        ),
      this.database
        .prepare(
          `UPDATE expenses SET title = ?, description = ?, paid_by = ?, currency = ?,
             original_amount = ?, converted_amount = ?, expense_date = ?, expense_time = ?,
             split_type = ?, category_id = ?, updated_at = ?, version = version + 1
           WHERE id = ? AND group_id = ? AND status = 'ACTIVE' AND version = ?
             AND EXISTS (SELECT 1 FROM expense_revisions WHERE id = ?)`,
        )
        .bind(
          expense.title,
          expense.description,
          expense.paidBy.toString(),
          expense.amount.currency,
          amount,
          amount,
          toIsoDate(expense.expenseDate),
          expense.expenseTime,
          expense.splitType,
          expense.categoryId,
          updatedAt,
          expenseId,
          groupId,
          previousVersion,
          id,
        ),
      this.database
        .prepare(
          `DELETE FROM expense_splits WHERE expense_id = ?
           AND EXISTS (SELECT 1 FROM expense_revisions WHERE id = ?)`,
        )
        .bind(expenseId, id),
      ...expense.shares.map((share) =>
        this.database
          .prepare(
            `INSERT INTO expense_splits (expense_id, user_id, amount, percentage, shares)
             SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM expense_revisions WHERE id = ?)`,
          )
          .bind(
            expenseId,
            share.userId.toString(),
            share.amount.toString(),
            share.percentage?.toString() ?? null,
            share.shares ?? null,
            id,
          ),
      ),
    ]);
    return update?.meta.changes === 1;
  }

  listActive(groupId: GroupId): Promise<Expense[]> {
    return this.listByStatus(groupId, 'ACTIVE');
  }

  listDeleted(groupId: GroupId): Promise<Expense[]> {
    return this.listByStatus(groupId, 'DELETED');
  }

  private listByStatus(groupId: GroupId, status: ExpenseStatus): Promise<Expense[]> {
    return this.selectExpenses(
      `WHERE e.group_id = ? AND e.status = ?
       ORDER BY e.expense_date DESC, COALESCE(e.expense_time, '00:00') DESC, e.id DESC`,
      [groupId.toString(), status],
    );
  }

  async findActive(groupId: GroupId, expenseId: ExpenseId): Promise<Expense | null> {
    const [expense] = await this.selectExpenses(
      "WHERE e.id = ? AND e.group_id = ? AND e.status = 'ACTIVE'",
      [expenseId.toString(), groupId.toString()],
    );
    return expense ?? null;
  }

  private async selectExpenses(condition: string, values: string[]): Promise<Expense[]> {
    const { results } = await this.database
      .prepare(
        `${SELECT_EXPENSE_SHARES} ${condition}${condition.includes('ORDER BY') ? ',' : ' ORDER BY'} s.user_id`,
      )
      .bind(...values)
      .all<ExpenseShareRow>();
    // Las filas llegan agrupadas por gasto (en el orden pedido) y, dentro de cada uno, por usuario.
    const byExpense = new Map<string, ExpenseShareRow[]>();
    for (const row of results) {
      byExpense.set(row.id, [...(byExpense.get(row.id) ?? []), row]);
    }
    return [...byExpense.values()].map(toExpense);
  }
}

function toExpense(rows: ExpenseShareRow[]): Expense {
  const row = rows[0] as ExpenseShareRow;
  return Expense.restore({
    id: ExpenseId.fromString(row.id),
    groupId: GroupId.fromString(row.group_id),
    title: row.title,
    description: row.description,
    categoryId: row.category_id,
    paidBy: UserId.fromString(row.paid_by),
    amount: Money.parse(row.original_amount, row.currency),
    exchangeRate: row.exchange_rate,
    expenseDate: fromIsoDate(row.expense_date),
    expenseTime: row.expense_time,
    splitType: row.split_type,
    shares: rows.map((share) => ({
      userId: UserId.fromString(share.share_user_id),
      amount: Money.parse(share.share_amount, row.currency),
      ...(share.share_percentage === null
        ? {}
        : { percentage: Percentage.parse(share.share_percentage) }),
      ...(share.share_count === null ? {} : { shares: share.share_count }),
    })),
    calculationProfile: {
      id: row.calculation_profile_id,
      version: row.calculation_profile_version,
    },
    status: row.status,
    version: row.version,
    createdBy: UserId.fromString(row.created_by),
    createdAt: fromIsoDate(row.created_at),
    updatedAt: fromIsoDate(row.updated_at),
  });
}

/** La misma forma que `AUDIT_SNAPSHOT`, a partir del gasto que se va a guardar. */
function auditValues(expense: Expense): object {
  return {
    groupId: expense.groupId.toString(),
    title: expense.title,
    description: expense.description,
    categoryId: expense.categoryId,
    paidBy: expense.paidBy.toString(),
    amount: expense.amount.toString(),
    currency: expense.amount.currency,
    expenseDate: toIsoDate(expense.expenseDate),
    expenseTime: expense.expenseTime,
    splitType: expense.splitType,
    status: expense.status,
    resourceVersion: expense.version,
    splits: expense.shares.map((share) => ({
      userId: share.userId.toString(),
      amount: share.amount.toString(),
      percentage: share.percentage?.toString() ?? null,
      shares: share.shares ?? null,
    })),
  };
}
