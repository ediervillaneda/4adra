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

  async confirm(groupId: string, payment: Settlement, key: string): Promise<Settlement> {
    const response = await firstValueFrom(
      this.http.post<ApiSuccessEnvelope<Settlement>>(
        `${this.url(groupId)}/${encodeURIComponent(payment.id)}/confirm`,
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

export function settlementErrorMessage(error: unknown): string {
  const body =
    error instanceof HttpErrorResponse ? (error.error as Partial<ApiErrorEnvelope> | null) : null;
  return TEXTS.settlements.errors[body?.error?.code ?? ''] ?? TEXTS.errors.generic;
}
