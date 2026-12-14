import {
  ChangeDetectionStrategy,
  Component,
  PendingTasks,
  computed,
  inject,
  signal,
} from '@angular/core';
import { formatMoney } from '../../shared/money-format';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import {
  settlementErrorMessage,
  SettlementsService,
} from '../../core/settlements/settlements.service';
import {
  GroupSettlementSuggestions,
  GroupSummary,
  NewSettlementRequest,
  Settlement,
} from '../../shared/api';
import { SHEET_STYLES } from '../../shared/sheet';
import { TEXTS } from '../../shared/texts';
import { SettlementPerson } from '../../shared/settlement-people';

export interface RegisterPaymentDialogInput {
  group: GroupSummary;
  actorId: string | undefined;
  people: readonly SettlementPerson[];
  /** Miembros activos: los demás de `people` son exmiembros. */
  activeIds: ReadonlySet<string>;
  /** Transferencias de "Para quedar al día"; vacío si no se pudieron cargar. */
  suggestions: GroupSettlementSuggestions['suggestions'];
}

@Component({
  selector: 'app-register-payment-dialog',
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="sheet-header">
      <h1>{{ texts.register }}</h1>
      <button
        mat-icon-button
        mat-dialog-close
        type="button"
        data-testid="close-payment"
        [attr.aria-label]="cancel"
        [disabled]="saving()"
      >
        <mat-icon>close</mat-icon>
      </button>
    </header>
    <form (ngSubmit)="submit()">
      @if (fixedPayer; as payer) {
        <div class="field">
          <span class="label">{{ texts.from }}</span>
          <span class="value" data-testid="payment-payer">{{ payer.displayName }}</span>
        </div>
      } @else {
        <label class="field">
          <span class="label">{{ texts.from }}</span>
          <select required name="from" data-testid="payment-from" [(ngModel)]="from">
            <option value="">{{ texts.choose }}</option>
            @for (person of payers; track person.userId) {
              <option [value]="person.userId">{{ person.displayName }}</option>
            }
          </select>
        </label>
      }
      <div class="amount-row">
        <input
          class="amount"
          required
          name="amount"
          data-testid="payment-amount"
          inputmode="decimal"
          placeholder="0"
          [attr.aria-label]="texts.amount(config.group.defaultCurrency)"
          [ngModel]="amount()"
          (ngModelChange)="typed.set($event)"
        />
        <span class="currency">{{ config.group.defaultCurrency }}</span>
      </div>
      @if (suggested(); as value) {
        <p class="hint" data-testid="payment-suggestion">
          {{ texts.suggestedAmount(format(value)) }}
          @if (amount() !== value) {
            <button mat-button type="button" data-testid="use-suggestion" (click)="typed.set(null)">
              {{ texts.useSuggestedAmount }}
            </button>
          }
        </p>
      }
      <label class="field">
        <span class="label">{{ texts.to }}</span>
        <select
          required
          name="to"
          data-testid="payment-to"
          [ngModel]="recipient()"
          (ngModelChange)="to.set($event)"
        >
          <option value="">{{ texts.choose }}</option>
          @for (person of recipients(); track person.userId) {
            <option [value]="person.userId">{{ person.displayName }}</option>
          }
        </select>
      </label>
      <label class="field">
        <span class="label">{{ texts.note }}</span>
        <textarea name="note" maxlength="500" rows="1" [(ngModel)]="note"></textarea>
      </label>
      @if (error(); as message) {
        <p role="alert" class="error">{{ message }}</p>
      }
      <button
        mat-flat-button
        class="save"
        type="submit"
        [disabled]="!canSubmit()"
        data-testid="submit-payment"
      >
        {{ texts.register }}
      </button>
    </form>
  `,
  styles: [
    SHEET_STYLES,
    `
      .value {
        overflow-wrap: anywhere;
      }
      .hint {
        margin: 0;
        text-align: center;
        color: var(--mat-sys-on-surface-variant);
      }
    `,
  ],
  host: { class: 'in-dialog' },
})
export class RegisterPaymentDialogComponent {
  protected readonly config = inject<RegisterPaymentDialogInput>(MAT_DIALOG_DATA);
  private readonly dialog =
    inject<MatDialogRef<RegisterPaymentDialogComponent, Settlement>>(MatDialogRef);
  private readonly settlements = inject(SettlementsService);
  private readonly pendingTasks = inject(PendingTasks);
  protected readonly texts = TEXTS.settlements;
  protected readonly cancel = TEXTS.common.cancel;
  /** Como en el backend: cada quien registra lo que paga, y además lo que debía un exmiembro. */
  protected readonly payers = this.config.people.filter(
    ({ userId }) => userId === this.config.actorId || !this.config.activeIds.has(userId),
  );
  protected readonly from = signal(
    this.config.activeIds.has(this.config.actorId ?? '') ? this.config.actorId! : '',
  );
  /** Si solo puedes pagar tú, el nombre va fijo: no hay nada que elegir. */
  protected readonly fixedPayer =
    this.payers.length === 1 && this.payers[0]!.userId === this.from() ? this.payers[0] : null;
  protected readonly to = signal('');
  /** Por un exmiembro, quien no es Owner solo puede registrar lo que recibe. */
  private readonly mustReceive = computed(
    () =>
      !!this.from() &&
      !this.config.activeIds.has(this.from()) &&
      this.config.group.role !== 'OWNER',
  );
  protected readonly recipients = computed(() =>
    this.mustReceive()
      ? this.config.people.filter(({ userId }) => userId === this.config.actorId)
      : this.config.people,
  );
  protected readonly recipient = computed(() =>
    this.mustReceive() ? (this.config.actorId ?? '') : this.to(),
  );
  /** `null` mientras no se escriba: el campo muestra lo sugerido. */
  protected readonly typed = signal<string | null>(null);
  /** Lo que falta para que quien paga quede al día con quien recibe. */
  protected readonly suggested = computed(
    () =>
      this.config.suggestions.find(
        ({ fromUser, toUser }) => fromUser === this.from() && toUser === this.recipient(),
      )?.amount ?? null,
  );
  protected readonly amount = computed(() => this.typed() ?? this.suggested() ?? '');
  protected readonly note = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly canSubmit = computed(
    () => !!this.from() && !!this.recipient() && !!this.amount().trim() && !this.saving(),
  );
  private attempt: { fingerprint: string; key: string } | undefined;

  protected format(value: string): string {
    return formatMoney(value, this.config.group.defaultCurrency);
  }

  protected submit(): void {
    if (!this.canSubmit()) return;
    const note = this.note().trim();
    const request: NewSettlementRequest = {
      fromUser: this.from(),
      toUser: this.recipient(),
      amount: this.amount().trim(),
      ...(note ? { note } : {}),
    };
    const fingerprint = JSON.stringify(request);
    const key = this.attempt?.fingerprint === fingerprint ? this.attempt.key : crypto.randomUUID();
    this.attempt = { fingerprint, key };
    this.saving.set(true);
    this.error.set(null);
    void this.pendingTasks.run(async () => {
      try {
        this.dialog.close(await this.settlements.create(this.config.group.id, request, key));
      } catch (error) {
        this.error.set(settlementErrorMessage(error));
      } finally {
        this.saving.set(false);
      }
    });
  }
}
