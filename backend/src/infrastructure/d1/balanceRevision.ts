import { BalanceRevision } from '../../domain/balance/BalanceRevision';

// Las versiones cubren editar, eliminar y restaurar gastos. Los pagos confirmados son inmutables.
export const BALANCE_REVISION_MATCHES = `(
  (SELECT json_group_array(json_array(id, version))
   FROM (SELECT id, version FROM expenses WHERE group_id = ? AND status = 'ACTIVE' ORDER BY id)) = ?
  AND (SELECT json_group_array(id)
       FROM (SELECT id FROM settlements WHERE group_id = ? AND status = 'CONFIRMED' ORDER BY id)) = ?
)`;

export function bindBalanceRevision(groupId: string, revision: BalanceRevision): string[] {
  return [
    groupId,
    JSON.stringify(revision.expenses),
    groupId,
    JSON.stringify(revision.confirmedSettlements),
  ];
}
