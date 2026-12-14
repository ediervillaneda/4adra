import {
  ChangeDetectionStrategy,
  Component,
  PendingTasks,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import {
  settlementErrorMessage,
  SettlementsService,
} from '../../core/settlements/settlements.service';
import { GroupSummary, NewSettlementRequest, Settlement } from '../../shared/api';
import { SHEET_STYLES } from '../../shared/sheet';
import { TEXTS } from '../../shared/texts';
import { SettlementPerson } from '../../shared/settlement-people';

export interface RegisterPaymentDialogInput {
  group: GroupSummary;
  actorId: string | undefined;
  people: readonly SettlementPerson[];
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
      <label class="field">
        <span class="label">{{ texts.from }}</span>
        <select required name="from" data-testid="payment-from" [(ngModel)]="from">
          <option value="">{{ texts.choose }}</option>
          @for (person of config.people; track person.userId) {
            <option [value]="person.userId">{{ person.displayName }}</option>
          }
        </select>
      </label>
      <div class="amount-row">
        <input
          class="amount"
          required
          name="amount"
          data-testid="payment-amount"
          inputmode="decimal"
          placeholder="0"
          [attr.aria-label]="texts.amount(config.group.defaultCurrency)"
          [(ngModel)]="amount"
        />
        <span class="currency">{{ config.group.defaultCurrency }}</span>
      </div>
      <label class="field">
        <span class="label">{{ texts.to }}</span>
        <select required name="to" data-testid="payment-to" [(ngModel)]="to">
          <option value="">{{ texts.choose }}</option>
          @for (person of config.people; track person.userId) {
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
  styles: SHEET_STYLES,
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
  protected readonly from = signal(this.config.actorId ?? '');
  protected readonly to = signal('');
  protected readonly amount = signal('');
  protected readonly note = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly canSubmit = computed(
    () => !!this.from() && !!this.to() && !!this.amount().trim() && !this.saving(),
  );
  private attempt: { fingerprint: string; key: string } | undefined;

  protected submit(): void {
    if (!this.canSubmit()) return;
    const note = this.note().trim();
    const request: NewSettlementRequest = {
      fromUser: this.from(),
      toUser: this.to(),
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
