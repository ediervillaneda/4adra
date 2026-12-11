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
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  settlementErrorMessage,
  SettlementsService,
} from '../../core/settlements/settlements.service';
import { GroupSummary, NewSettlementRequest, Settlement } from '../../shared/api';
import { TEXTS } from '../../shared/texts';
import { SettlementPerson } from '../../shared/settlement-people';

export interface RegisterPaymentDialogInput {
  group: GroupSummary;
  actorId: string | undefined;
  people: readonly SettlementPerson[];
}

@Component({
  selector: 'app-register-payment-dialog',
  imports: [FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ texts.register }}</h2>
    <form (ngSubmit)="submit()">
      <mat-dialog-content>
        <mat-form-field>
          <mat-label>{{ texts.from }}</mat-label>
          <select
            matNativeControl
            required
            name="from"
            data-testid="payment-from"
            [(ngModel)]="from"
          >
            <option value="">{{ texts.choose }}</option>
            @for (person of config.people; track person.userId) {
              <option [value]="person.userId">{{ person.displayName }}</option>
            }
          </select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ texts.to }}</mat-label>
          <select matNativeControl required name="to" data-testid="payment-to" [(ngModel)]="to">
            <option value="">{{ texts.choose }}</option>
            @for (person of config.people; track person.userId) {
              <option [value]="person.userId">{{ person.displayName }}</option>
            }
          </select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ texts.amount(config.group.defaultCurrency) }}</mat-label>
          <input
            matInput
            required
            name="amount"
            data-testid="payment-amount"
            inputmode="decimal"
            [(ngModel)]="amount"
          />
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ texts.note }}</mat-label>
          <textarea matInput name="note" maxlength="500" [(ngModel)]="note"></textarea>
        </mat-form-field>
        @if (error(); as message) {
          <p role="alert" class="error">{{ message }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">
          {{ cancel }}
        </button>
        <button
          mat-flat-button
          type="submit"
          [disabled]="!canSubmit()"
          data-testid="submit-payment"
        >
          {{ texts.register }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    mat-form-field {
      display: block;
    }
    .error {
      color: var(--mat-sys-error);
    }
  `,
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
    this.dialog.disableClose = true;
    void this.pendingTasks.run(async () => {
      try {
        this.dialog.close(await this.settlements.create(this.config.group.id, request, key));
      } catch (error) {
        this.error.set(settlementErrorMessage(error));
      } finally {
        this.saving.set(false);
        this.dialog.disableClose = false;
      }
    });
  }
}
