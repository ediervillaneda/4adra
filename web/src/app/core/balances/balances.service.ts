import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiSuccessEnvelope, GroupBalances, GroupSettlementSuggestions } from '../../shared/api';

/** Balance de un grupo (docs/api/Balances.md). Lo calcula el backend; aquí solo se pide. */
@Injectable({ providedIn: 'root' })
export class BalancesService {
  private readonly http = inject(HttpClient);

  async getBalances(groupId: string): Promise<GroupBalances> {
    const response = await firstValueFrom(
      this.http.get<ApiSuccessEnvelope<GroupBalances>>(
        `/api/v1/groups/${encodeURIComponent(groupId)}/balances`,
      ),
    );
    return response.data;
  }

  async getSettlementSuggestions(groupId: string): Promise<GroupSettlementSuggestions> {
    const response = await firstValueFrom(
      this.http.get<ApiSuccessEnvelope<GroupSettlementSuggestions>>(
        `/api/v1/groups/${encodeURIComponent(groupId)}/settlement-suggestions`,
      ),
    );
    return response.data;
  }
}
