/** Cómo se abre un popup en forma de hoja (ver `.sheet-dialog` en styles.scss). */
export const SHEET_DIALOG = {
  width: '560px',
  maxWidth: 'calc(100vw - 16px)',
  maxHeight: '92dvh',
  panelClass: 'sheet-dialog',
};

/** Estilo común de esos popups: gastos y edición del grupo. */
export const SHEET_STYLES = `
    :host {
      display: block;
      max-width: 560px;
      margin: 0 auto;
    }
    :host(.in-dialog) {
      padding: 16px 24px 24px;
    }
    .sheet-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    h1 {
      margin: 0;
      font: var(--mat-sys-title-large);
    }
    form {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }
    .label,
    legend {
      font: var(--mat-sys-label-medium);
      color: var(--mat-sys-on-surface-variant);
    }
    input,
    select,
    textarea {
      font: var(--mat-sys-body-large);
      color: var(--mat-sys-on-surface);
      background: transparent;
      border: 0;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      padding: 6px 0;
      min-width: 0;
    }
    option {
      background: var(--mat-sys-surface-container);
    }
    .person,
    .participant {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .person select {
      font-weight: 600;
    }
    .avatar {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 40px;
      height: 40px;
      overflow: hidden;
      border-radius: 50%;
      background: var(--mat-sys-surface-container-highest);
    }
    .avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .amount-row {
      display: flex;
      align-items: baseline;
      justify-content: flex-end;
      gap: 12px;
      color: var(--mat-sys-primary);
    }
    .amount {
      width: 100%;
      text-align: right;
      border: 0;
      color: inherit;
      font: var(--mat-sys-display-medium);
      font-weight: 700;
    }
    .currency {
      font: var(--mat-sys-title-large);
    }
    .participants {
      display: flex;
      flex-direction: column;
      gap: 8px;
      border: 0;
      margin: 0;
      padding: 0;
    }
    .split {
      align-self: flex-end;
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-primary);
      border: 0;
    }
    mat-checkbox {
      flex: 1;
      min-width: 0;
    }
    /* El nombre ocupa todo el ancho (junto al avatar) y la casilla queda al borde derecho. */
    mat-checkbox ::ng-deep .mdc-form-field {
      display: flex;
      width: 100%;
    }
    mat-checkbox ::ng-deep .mdc-label {
      flex: 1;
      text-align: left;
    }
    .exact {
      width: 7rem;
      text-align: right;
    }
    .when {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
    }
    .who {
      display: flex;
      flex-direction: column;
    }
    .danger {
      --mat-button-text-label-text-color: var(--mat-sys-error);
      --mat-button-text-state-layer-color: var(--mat-sys-error);
    }
    .save {
      width: 100%;
    }
    .hint {
      color: var(--mat-sys-on-surface-variant);
      margin: 0;
    }
    .error {
      color: var(--mat-sys-error);
      font: var(--mat-sys-body-small);
      margin: 0;
    }
  `;
