import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  ApiErrorEnvelope,
  ApiSuccessEnvelope,
  NewSettlementRequest,
  Settlement,
} from '../../shared/api';
import { TEXTS } from '../../shared/texts';

export type SettlementAction = 'confirm' | 'cancel' | 'reject' | 'void';

@Injectable({ providedIn: 'root' })
export class SettlementsService {
  private readonly http = inject(HttpClient);

  async list(groupId: string): Promise<Settlement[]> {
    const response = await firstValueFrom(
      this.http.get<ApiSuccessEnvelope<Settlement[]>>(this.url(groupId)),
    );
    return response.data;
  }

  async create(groupId: string, request: NewSettlementRequest, key: string): Promise<Settlement> {
    const response = await firstValueFrom(
      this.http.post<ApiSuccessEnvelope<Settlement>>(this.url(groupId), request, {
        headers: { 'Idempotency-Key': key },
      }),
    );
    return response.data;
  }

  async transition(
    groupId: string,
    payment: Settlement,
    action: SettlementAction,
    key: string,
  ): Promise<Settlement> {
    const response = await firstValueFrom(
      this.http.post<ApiSuccessEnvelope<Settlement>>(
        `${this.url(groupId)}/${encodeURIComponent(payment.id)}/${action}`,
        null,
        { headers: { 'Idempotency-Key': key, 'If-Match': String(payment.resourceVersion) } },
      ),
    );
    return response.data;
  }

  private url(groupId: string): string {
    return `/api/v1/groups/${encodeURIComponent(groupId)}/settlements`;
  }
}

export function settlementErrorCode(error: unknown): string | undefined {
  const body =
    error instanceof HttpErrorResponse ? (error.error as Partial<ApiErrorEnvelope> | null) : null;
  return body?.error?.code;
}

export function settlementErrorMessage(error: unknown): string {
  return TEXTS.settlements.errors[settlementErrorCode(error) ?? ''] ?? TEXTS.errors.generic;
}
