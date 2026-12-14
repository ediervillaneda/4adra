import { HttpErrorResponse } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { ExpensesService } from '../../core/expenses/expenses.service';
import { ApiErrorEnvelope } from '../../shared/api';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../shared/confirm-dialog.component';
import { TEXTS } from '../../shared/texts';

const DELETE_ERROR_MESSAGES = new Map([
  ['GROUP_ARCHIVED', TEXTS.expenses.saveErrors['GROUP_ARCHIVED']],
  ['PERMISSION_DENIED', TEXTS.expenses.deletePermissionDenied],
  ['GROUP_NOT_FOUND', TEXTS.groups.notFoundTitle],
  ['EXPENSE_NOT_FOUND', TEXTS.expenses.notFoundTitle],
  ['STALE_VERSION', TEXTS.expenses.staleVersion],
]);

/** Pide confirmación y elimina el gasto; emite `true` si se eliminó. */
export function confirmDeleteExpense(
  dialog: MatDialog,
  expenses: ExpensesService,
  target: { groupId: string; expenseId: string; version: number },
): Observable<true | undefined> {
  return dialog
    .open<ConfirmDialogComponent, ConfirmDialogData, true>(ConfirmDialogComponent, {
      data: {
        title: TEXTS.expenses.deleteTitle,
        message: TEXTS.expenses.deleteMessage,
        confirmLabel: TEXTS.expenses.delete,
        confirm: async () => {
          try {
            await expenses.deleteExpense(target.groupId, target.expenseId, target.version);
          } catch (error) {
            if (!(error instanceof HttpErrorResponse)) {
              throw error;
            }
            const body = error.error as Partial<ApiErrorEnvelope> | null;
            throw new Error(
              DELETE_ERROR_MESSAGES.get(body?.error?.code ?? '') ?? TEXTS.errors.generic,
              { cause: error },
            );
          }
        },
      },
    })
    .afterClosed();
}
