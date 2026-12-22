import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiErrorEnvelope, ApiSuccessEnvelope, Expense, NewExpenseRequest } from '../../shared/api';
import { TEXTS } from '../../shared/texts';

/** El backend rechazó campos del gasto; los mensajes ya están en español, por campo del formulario. */
export class ExpenseValidationError extends Error {
  constructor(readonly fieldErrors: Record<string, string>) {
    super('VALIDATION_ERROR');
  }
}

/** Mensaje por `reason` de VALIDATION_ERROR (los de grupos más los propios del gasto). */
function messageFor(reason: string | undefined): string {
  if (reason === 'must_be_day_at_midnight_utc') {
    return TEXTS.expenses.invalidDate;
  }
  return TEXTS.groups.errors[reason ?? 'unknown'] ?? TEXTS.groups.errors['unknown'];
}

/**
 * Un 400 de campos (VALIDATION_ERROR, INVALID_AMOUNT) o un 422 MEMBER_NOT_ACTIVE pasa a
 * ExpenseValidationError; el resto, tal cual.
 */
function toExpenseValidationError(error: unknown, request: NewExpenseRequest): unknown {
  const { currency } = request;
  const body =
    error instanceof HttpErrorResponse && (error.status === 400 || error.status === 422)
      ? (error.error as Partial<ApiErrorEnvelope> | null)
      : null;
  if (body?.error?.code === 'MEMBER_NOT_ACTIVE') {
    return new ExpenseValidationError({ participants: TEXTS.expenses.memberNotActive });
  }
  if (body?.error?.code === 'INVALID_SPLIT') {
    if (request.split.type === 'SHARES') {
      return new ExpenseValidationError({ participants: TEXTS.expenses.invalidSharesSplit });
    }
    const invalidMessages = {
      PERCENTAGE: TEXTS.expenses.invalidPercentageSplit,
      CUSTOM: TEXTS.expenses.invalidCustomSplit,
    };
    const message =
      invalidMessages[request.split.type as keyof typeof invalidMessages] ??
      TEXTS.expenses.invalidSplit;
    return new ExpenseValidationError({ participants: message });
  }
  if (body?.error?.code === 'INVALID_AMOUNT') {
    return new ExpenseValidationError({ amount: TEXTS.expenses.invalidAmount(currency) });
  }
  if (body?.error?.code !== 'VALIDATION_ERROR') {
    return error;
  }
  const fieldErrors: Record<string, string> = {};
  for (const detail of body.error.details ?? []) {
    if (detail.field) {
      fieldErrors[detail.field] = messageFor(detail.reason);
    }
  }
  return new ExpenseValidationError(fieldErrors);
}

/** Gastos de un grupo (docs/api/Expenses.md). El backend reparte y valida; aquí solo se pide. */
@Injectable({ providedIn: 'root' })
export class ExpensesService {
  private readonly http = inject(HttpClient);

  /** Gastos del más reciente al más antiguo (el orden lo da el backend). */
  async listExpenses(groupId: string, status?: 'ACTIVE' | 'DELETED'): Promise<Expense[]> {
    const response = await firstValueFrom(
      this.http.get<ApiSuccessEnvelope<Expense[]>>(
        `/api/v1/groups/${encodeURIComponent(groupId)}/expenses`,
        status ? { params: { status } } : {},
      ),
    );
    return response.data;
  }

  async getExpense(groupId: string, expenseId: string): Promise<Expense> {
    const response = await firstValueFrom(
      this.http.get<ApiSuccessEnvelope<Expense>>(
        `/api/v1/groups/${encodeURIComponent(groupId)}/expenses/${encodeURIComponent(expenseId)}`,
      ),
    );
    return response.data;
  }

  async deleteExpense(groupId: string, expenseId: string, version: number): Promise<void> {
    await firstValueFrom(
      this.http.delete<ApiSuccessEnvelope<{ deleted: true }>>(
        `/api/v1/groups/${encodeURIComponent(groupId)}/expenses/${encodeURIComponent(expenseId)}`,
        { headers: new HttpHeaders({ 'If-Match': String(version) }) },
      ),
    );
  }

  async restoreExpense(groupId: string, expenseId: string, version: number): Promise<void> {
    await firstValueFrom(
      this.http.post<ApiSuccessEnvelope<{ restored: true }>>(
        `/api/v1/groups/${encodeURIComponent(groupId)}/expenses/${encodeURIComponent(expenseId)}/restore`,
        null,
        { headers: new HttpHeaders({ 'If-Match': String(version) }) },
      ),
    );
  }

  async updateExpense(
    groupId: string,
    expenseId: string,
    request: NewExpenseRequest,
    idempotencyKey: string,
    version: number,
  ): Promise<void> {
    try {
      await firstValueFrom(
        this.http.patch<ApiSuccessEnvelope<Expense>>(
          `/api/v1/groups/${encodeURIComponent(groupId)}/expenses/${encodeURIComponent(expenseId)}`,
          request,
          {
            headers: new HttpHeaders({
              'Idempotency-Key': idempotencyKey,
              'If-Match': String(version),
            }),
          },
        ),
      );
    } catch (error) {
      throw toExpenseValidationError(error, request);
    }
  }

  /**
   * Registra un gasto. La misma `idempotencyKey` en un reintento devuelve el gasto ya creado en
   * vez de duplicarlo (docs/api/Expenses.md).
   */
  async createExpense(
    groupId: string,
    request: NewExpenseRequest,
    idempotencyKey: string,
  ): Promise<Expense> {
    try {
      const response = await firstValueFrom(
        this.http.post<ApiSuccessEnvelope<Expense>>(
          `/api/v1/groups/${encodeURIComponent(groupId)}/expenses`,
          request,
          { headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) },
        ),
      );
      return response.data;
    } catch (error) {
      throw toExpenseValidationError(error, request);
    }
  }
}
