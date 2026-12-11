import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

/** Flecha para volver, arriba a la izquierda. El texto queda para lectores de pantalla y al pasar el puntero. */
@Component({
  selector: 'app-back-link',
  imports: [RouterLink, MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a mat-button [routerLink]="link()" [attr.aria-label]="label()" [title]="label()">
      <mat-icon>arrow_back</mat-icon>
    </a>
  `,
  styles: `
    :host {
      display: block;
    }
    /* Píldora azul claro: sola, la flecha se pierde. */
    a {
      min-width: 64px;
      --mat-button-text-horizontal-padding: 0;
      --mat-button-text-icon-spacing: 0;
      --mat-button-text-icon-offset: 0;
      --mat-button-text-container-shape: 999px;
      --mat-button-text-container-height: 40px;
      --mat-button-text-label-text-color: var(--mat-sys-on-secondary-container);
      --mat-button-text-state-layer-color: var(--mat-sys-on-secondary-container);
      background: var(--mat-sys-secondary-container);
    }
  `,
})
export class BackLinkComponent {
  readonly link = input.required<string[]>();
  readonly label = input.required<string>();
}
