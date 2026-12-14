import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  PendingTasks,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { BalancesService } from '../../core/balances/balances.service';
import { GroupsService } from '../../core/groups/groups.service';
import {
  SettlementAction,
  settlementErrorCode,
  settlementErrorMessage,
  SettlementsService,
} from '../../core/settlements/settlements.service';
import {
  BalanceMember,
  GroupSettlementSuggestions,
  GroupSummary,
  Settlement,
} from '../../shared/api';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../shared/confirm-dialog.component';
import { formatPaymentDate, formatMoney } from '../../shared/money-format';
import { SettlementPerson, settlementPeople } from '../../shared/settlement-people';
import { SHEET_DIALOG } from '../../shared/sheet';
import { TEXTS } from '../../shared/texts';
import {
  RegisterPaymentDialogComponent,
  RegisterPaymentDialogInput,
} from './register-payment-dialog.component';

@Component({
  selector: 'app-settlement-list',
  imports: [MatButtonModule, MatCardModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="history" [attr.aria-label]="texts.tabTitle">
      <div class="actions">
        @if (canRegister()) {
          <button
            mat-fab
            extended
            type="button"
            class="fab fab-center"
            data-testid="register-payment"
            [disabled]="loading() || failed()"
            (click)="register()"
          >
            <mat-icon>add</mat-icon>{{ texts.register }}
          </button>
        }
      </div>
      @if (transitionError(); as error) {
        <p role="alert">{{ error }}</p>
      }
      @if (loading()) {
        <p role="status">{{ texts.loading }}</p>
      } @else if (failed()) {
        <p role="alert">{{ texts.loadError }}</p>
        <button mat-button type="button" (click)="load()">{{ texts.retry }}</button>
      } @else if (payments().length === 0) {
        <p>{{ texts.empty }}</p>
      }
      @if (!loading() && payments().length > 0) {
        <ul>
          @for (payment of payments(); track payment.id) {
            <li>
              <mat-card appearance="outlined">
                <mat-card-content>
                  <strong>{{ transfer(payment) }}</strong>
                  <p>
                    {{ statusOf(payment) }} ·
                    {{ formatDate(payment.createdAt) }}
                  </p>
                  @if (payment.note) {
                    <p>{{ payment.note }}</p>
                  }
                </mat-card-content>
                @if (
                  !failed() &&
                  (payment.canConfirm || payment.canCancel || payment.canReject || payment.canVoid)
                ) {
                  <mat-card-actions class="actions">
                    @if (payment.canConfirm) {
                      <button
                        mat-stroked-button
                        type="button"
                        data-testid="confirm-payment"
                        (click)="transition(payment, 'confirm')"
                      >
                        {{ texts.confirm }}
                      </button>
                    }
                    @if (payment.canCancel) {
                      <button
                        mat-stroked-button
                        type="button"
                        data-testid="cancel-payment"
                        (click)="transition(payment, 'cancel')"
                      >
                        {{ texts.cancel }}
                      </button>
                    }
                    @if (payment.canReject) {
                      <button
                        mat-stroked-button
                        type="button"
                        data-testid="reject-payment"
                        (click)="transition(payment, 'reject')"
                      >
                        {{ texts.reject }}
                      </button>
                    }
                    @if (payment.canVoid) {
                      <button
                        mat-stroked-button
                        type="button"
                        data-testid="void-payment"
                        (click)="transition(payment, 'void')"
                      >
                        {{ texts.void }}
                      </button>
                    }
                  </mat-card-actions>
                }
              </mat-card>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    .history {
      padding: 1rem;
      /* Deja ver la última tarjeta por encima del botón flotante. */
      padding-bottom: 80px;
      overflow-wrap: anywhere;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    ul {
      display: grid;
      gap: 0.75rem;
      list-style: none;
      padding: 0;
    }
    mat-card-content {
      padding-top: 1rem;
    }
    mat-card-content p {
      margin: 0.25rem 0 0;
    }
  `,
})
export class SettlementListComponent implements OnInit {
  readonly group = input.required<GroupSummary>();
  readonly actorId = input<string>();
  private readonly groupsService = inject(GroupsService);
  private readonly balancesService = inject(BalancesService);
  private readonly service = inject(SettlementsService);
  private readonly dialogs = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pendingTasks = inject(PendingTasks);
  protected readonly texts = TEXTS.settlements;
  protected readonly payments = signal<Settlement[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly transitionError = signal<string | null>(null);
  protected readonly formatDate = formatPaymentDate;
  /** Para llenar el monto al registrar un pago; se ven en Balances. */
  private readonly suggestions = signal<GroupSettlementSuggestions | null>(null);
  private readonly balances = signal<BalanceMember[]>([]);
  private readonly members = signal<SettlementPerson[]>([]);
  protected readonly canRegister = computed(
    () => this.group().status === 'ACTIVE' && this.group().role !== 'READ_ONLY',
  );
  private readonly people = computed(() =>
    settlementPeople(this.members(), this.balances(), this.payments()),
  );
  private readonly names = computed(
    () => new Map(this.people().map(({ userId, displayName }) => [userId, displayName])),
  );

  ngOnInit(): void {
    this.load();
  }

  private loadSuggestions(): void {
    this.suggestions.set(null);
    void this.pendingTasks.run(async () => {
      try {
        this.suggestions.set(await this.balancesService.getSettlementSuggestions(this.group().id));
      } catch {
        // Sin sugerencias el monto se escribe a mano.
      }
    });
  }

  protected load(): void {
    this.loadSuggestions();
    this.loading.set(true);
    this.failed.set(false);
    void this.pendingTasks.run(async () => {
      try {
        const groupId = this.group().id;
        const [payments, balances, members] = await Promise.all([
          this.service.list(groupId),
          this.balancesService.getBalances(groupId),
          this.groupsService.listMembers(groupId),
        ]);
        this.members.set(members);
        this.balances.set(balances.members);
        this.payments.set(payments);
      } catch {
        this.failed.set(true);
      } finally {
        this.loading.set(false);
      }
    });
  }

  protected statusOf(payment: Settlement): string {
    if (payment.reversesId) return this.texts.reversal;
    return payment.reversedById ? this.texts.voided : this.texts.status[payment.status];
  }

  protected transfer(payment: Settlement): string {
    const name = (id: string) => this.names().get(id) ?? TEXTS.expenses.formerMember;
    return this.texts.transfer(
      name(payment.fromUser),
      name(payment.toUser),
      formatMoney(payment.amount, payment.currency),
    );
  }

  protected register(): void {
    const participants = new Set([
      ...this.members().map(({ userId }) => userId),
      ...this.balances().map(({ userId }) => userId),
    ]);
    this.dialogs
      .open<RegisterPaymentDialogComponent, RegisterPaymentDialogInput, Settlement>(
        RegisterPaymentDialogComponent,
        {
          data: {
            group: this.group(),
            actorId: this.actorId(),
            people: this.people().filter(({ userId }) => participants.has(userId)),
            suggestions: this.suggestions()?.suggestions ?? [],
            activeIds: new Set(this.members().map(({ userId }) => userId)),
          },
          ...SHEET_DIALOG,
          // Un toque fuera no debe borrar lo escrito: se cierra con la X.
          disableClose: true,
        },
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((payment) => {
        if (payment) {
          this.showPayment(payment);
          this.load();
        }
      });
  }

  protected transition(payment: Settlement, action: SettlementAction): void {
    this.transitionError.set(null);
    const key = crypto.randomUUID();
    this.dialogs.open<ConfirmDialogComponent, ConfirmDialogData, true>(ConfirmDialogComponent, {
      data: {
        title: this.texts[`${action}Title`],
        message: this.texts[`${action}Message`](this.transfer(payment)),
        confirmLabel: action === 'confirm' ? this.texts.confirm : this.texts[`${action}Title`],
        ...(action === 'confirm' ? {} : { dismissLabel: this.texts.dismiss }),
        confirm: async () => {
          try {
            this.showPayment(await this.service.transition(this.group().id, payment, action, key));
            // Cambió lo que se debe. La anulación, además, crea otro pago y cambia el original.
            if (action === 'void') this.load();
            else this.loadSuggestions();
          } catch (error) {
            this.payments.set([]);
            this.load();
            const code = settlementErrorCode(error);
            const message = settlementErrorMessage(error);
            if (
              code === 'STALE_VERSION' ||
              code === 'INVALID_SETTLEMENT_STATE' ||
              code === 'SETTLEMENT_NOT_VOIDABLE'
            ) {
              this.transitionError.set(message);
              return;
            }
            throw new Error(message, { cause: error });
          }
        },
      },
    });
  }

  private showPayment(payment: Settlement): void {
    this.payments.update((current) =>
      [payment, ...current.filter(({ id }) => id !== payment.id)].sort(
        (left, right) =>
          right.createdAt.localeCompare(left.createdAt) || left.id.localeCompare(right.id),
      ),
    );
  }
}
