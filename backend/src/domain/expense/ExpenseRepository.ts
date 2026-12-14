import { UserId } from '../user/UserId';
import { GroupId } from '../group/GroupId';
import { Expense, ExpenseStatus } from './Expense';
import { ExpenseId } from './ExpenseId';

/** Resultado de guardar un gasto con su clave de idempotencia. */
export type ExpenseCreationResult =
  | { status: 'CREATED'; expense: Expense }
  /** El autor ya había usado la clave con el mismo contenido: el gasto de entonces, sin crear otro. */
  | { status: 'REPLAYED'; expense: Expense }
  /** El autor ya había usado la clave con otro contenido. */
  | { status: 'IDEMPOTENCY_CONFLICT' }
  | { status: 'MEMBER_NOT_ACTIVE' }
  | { status: 'GROUP_NOT_FOUND' }
  | { status: 'GROUP_ARCHIVED' }
  | { status: 'PERMISSION_DENIED' };

export interface ExpenseRevision {
  id: string;
  expense: Expense;
  actorId: UserId;
  idempotencyKey: string;
  fingerprint: string;
  addedPeople: readonly UserId[];
  requestId: string;
}

export interface ExpenseRevisionKey {
  expenseId: string;
  fingerprint: string;
}

export interface ExpenseStatusChange {
  groupId: GroupId;
  expenseId: ExpenseId;
  actorId: UserId;
  version: number;
  at: Date;
  requestId: string;
}

/**
 * Toda escritura guarda su entrada de auditoría en la misma operación atómica que el cambio: o
 * quedan las dos o ninguna (docs/Security.md).
 */
export interface ExpenseRepository {
  /** Cambia un gasto activo solo si coinciden versión, grupo activo y rol autorizado. */
  softDelete(deletion: ExpenseStatusChange): Promise<boolean>;
  /** Reactiva un gasto eliminado con las mismas garantías que softDelete. */
  restore(change: ExpenseStatusChange): Promise<boolean>;
  findStatus(groupId: GroupId, expenseId: ExpenseId): Promise<ExpenseStatus | null>;
  findRevisionKey(actorId: UserId, key: string): Promise<ExpenseRevisionKey | null>;
  /** Reemplaza la versión anterior y guarda su revisión de forma atómica. */
  revise(revision: ExpenseRevision): Promise<boolean>;
  /**
   * Guarda el gasto y sus repartos en una sola operación atómica, salvo que su autor ya haya usado
   * esa `idempotencyKey`: entonces no guarda nada y compara `fingerprint` con el de aquella vez.
   */
  createIdempotent(
    expense: Expense,
    idempotencyKey: string,
    fingerprint: string,
    requestId: string,
  ): Promise<ExpenseCreationResult>;
  /**
   * Gastos del grupo por estado, por `expenseDate` descendente, luego por `expenseTime`
   * descendente (sin hora cuenta como 00:00) y luego por id descendente.
   */
  listActive(groupId: GroupId): Promise<Expense[]>;
  listDeleted(groupId: GroupId): Promise<Expense[]>;
  /** El gasto activo con ese id, solo si es de ese grupo; si no, `null`. */
  findActive(groupId: GroupId, expenseId: ExpenseId): Promise<Expense | null>;
}
