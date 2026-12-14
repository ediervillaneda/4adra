import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { TEXTS } from './texts';

/** Lo que se ve mientras algo carga o cuando falla, con la opción de reintentar. */
@Component({
  selector: 'app-load-state',
  imports: [MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (failed()) {
      <p role="alert">{{ texts.errors.generic }}</p>
      <button mat-stroked-button type="button" data-testid="retry" (click)="retry.emit()">
        {{ texts.settlements.retry }}
      </button>
    } @else {
      <p role="status">{{ texts.loading }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
      padding: 24px 0;
      text-align: center;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class LoadStateComponent {
  readonly failed = input(false);
  readonly retry = output();
  protected readonly texts = TEXTS;
}
