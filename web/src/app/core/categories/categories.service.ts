import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiSuccessEnvelope, Category } from '../../shared/api';

/** Catálogo de categorías (ADR-022). Cambia solo con un despliegue: se pide una vez por sesión. */
@Injectable({ providedIn: 'root' })
export class CategoriesService {
  private readonly http = inject(HttpClient);
  private readonly loaded = signal<Category[]>([]);
  private pending: Promise<void> | null = null;

  readonly categories = this.loaded.asReadonly();

  load(): Promise<void> {
    this.pending ??= this.fetch();
    return this.pending;
  }

  private async fetch(): Promise<void> {
    try {
      const response = await firstValueFrom(
        this.http.get<ApiSuccessEnvelope<Category[]>>('/api/v1/categories'),
      );
      this.loaded.set(response.data);
    } catch (error) {
      if (!(error instanceof HttpErrorResponse)) {
        throw error;
      }
      // El interceptor ya avisó; la próxima pantalla lo vuelve a pedir.
      this.pending = null;
    }
  }
}
