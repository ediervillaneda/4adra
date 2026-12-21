import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  PendingTasks,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { ExpensesService } from '../../../core/expenses/expenses.service';
import { GroupNotFoundError, GroupsService } from '../../../core/groups/groups.service';
import { ApiErrorEnvelope, Expense } from '../../../shared/api';
import { formatExpenseDate, formatMoney } from '../../../shared/money-format';
import { ToastService } from '../../../shared/toast.service';
import { TEXTS } from '../../../shared/texts';

interface DeletedExpenseRow {
  expense: Expense;
  payer: string;
  restoring: boolean;
  error: string | null;
}

function expenseErrorCode(error: unknown): string {
  if (error instanceof GroupNotFoundError) {
    return 'GROUP_NOT_FOUND';
  }
  if (error instanceof HttpErrorResponse) {
    const body = error.error as Partial<ApiErrorEnvelope> | null;
    return body?.error?.code ?? '';
  }
  return '';
}

@Component({
  selector: 'app-deleted-expenses',
  imports: [MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="deleted-expenses">
      <h2 #heading tabindex="-1">{{ texts.expenses.deletedTitle }}</h2>
      @if (loadError(); as error) {
        <p role="alert">{{ error }}</p>
        <button mat-stroked-button type="button" data-testid="retry" (click)="retry()">
          {{ texts.settlements.retry }}
        </button>
      } @else if (rows(); as rows) {
        @if (rows.length === 0) {
          <p>{{ texts.expenses.deletedEmpty }}</p>
        } @else {
          <ul>
            @for (row of rows; track row.expense.id) {
              <li>
                <div class="summary">
                  <h2>{{ row.expense.title }}</h2>
                  <p>{{ amountOf(row.expense) }} · {{ dateOf(row.expense) }}</p>
                  <p>{{ texts.expenses.paidBy(row.payer) }}</p>
                </div>
                <button
                  mat-stroked-button
                  type="button"
                  [disabled]="row.restoring"
                  [attr.aria-label]="texts.expenses.restoreLabel(row.expense.title)"
                  (click)="restore(row.expense.id)"
                >
                  {{ texts.expenses.restore }}
                </button>
                @if (row.error) {
                  <p class="restore-error" role="alert">{{ row.error }}</p>
                }
              </li>
            }
          </ul>
        }
      } @else {
        <p>{{ texts.loading }}</p>
      }
    </section>
  `,
  styles: `
    .deleted-expenses {
      max-width: 40rem;
    }
    .deleted-expenses > h2 {
      font: var(--mat-sys-title-large);
      margin-top: 16px;
    }
    ul {
      list-style: none;
      padding: 0;
    }
    li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 8px;
      padding-block: 12px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      overflow-wrap: anywhere;
    }
    .summary h2 {
      font: var(--mat-sys-title-medium);
      margin: 0;
    }
    li p {
      margin: 4px 0 0;
    }
    .restore-error {
      grid-column: 1 / -1;
      color: var(--mat-sys-error);
    }
  `,
})
export class DeletedExpensesComponent implements OnInit {
  private readonly expensesService = inject(ExpensesService);
  private readonly groupsService = inject(GroupsService);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly injector = inject(Injector);
  private readonly heading = viewChild.required<ElementRef<HTMLHeadingElement>>('heading');
  private readonly toast = inject(ToastService);
  /** El grupo del que se listan los gastos eliminados (pestaña del detalle del grupo). */
  readonly groupId = input.required<string>();
  /** Se emite al restaurar un gasto: cambia el total del grupo que muestra el encabezado. */
  readonly restored = output<void>();
  protected readonly texts = TEXTS;
  protected readonly rows = signal<DeletedExpenseRow[] | null>(null);
  protected readonly loadError = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  protected retry(): void {
    this.loadError.set(null);
    this.load();
  }

  private load(): void {
    this.pendingTasks.run(async () => {
      try {
        const [expenses, members] = await Promise.all([
          this.expensesService.listExpenses(this.groupId(), 'DELETED'),
          this.groupsService.listMembers(this.groupId()),
        ]);
        const names = new Map(members.map((member) => [member.userId, member.displayName]));
        this.rows.set(
          expenses.map((expense) => ({
            expense,
            payer: names.get(expense.paidBy) ?? TEXTS.expenses.formerMember,
            restoring: false,
            error: null,
          })),
        );
      } catch (error) {
        this.loadError.set(
          TEXTS.expenses.deletedLoadErrors[expenseErrorCode(error)] ??
            TEXTS.expenses.deletedLoadError,
        );
      }
    });
  }

  protected amountOf(expense: Expense): string {
    return formatMoney(expense.originalAmount, expense.currency);
  }

  protected dateOf(expense: Expense): string {
    return formatExpenseDate(expense.expenseDate);
  }

  protected restore(id: string): void {
    const row = this.rows()?.find(({ expense }) => expense.id === id);
    if (!row || row.restoring) {
      return;
    }
    this.updateRow(id, { restoring: true, error: null });
    this.pendingTasks.run(async () => {
      try {
        await this.expensesService.restoreExpense(this.groupId(), id, row.expense.resourceVersion);
        this.rows.update((rows) => rows?.filter(({ expense }) => expense.id !== id) ?? null);
        this.toast.success(this.texts.expenses.restoreSuccess(row.expense.title));
        this.restored.emit();
        afterNextRender(() => this.heading().nativeElement.focus(), { injector: this.injector });
      } catch (error) {
        this.updateRow(id, {
          restoring: false,
          error: TEXTS.expenses.restoreErrors[expenseErrorCode(error)] ?? TEXTS.errors.generic,
        });
      }
    });
  }

  private updateRow(id: string, changes: Pick<DeletedExpenseRow, 'restoring' | 'error'>): void {
    this.rows.update(
      (rows) => rows?.map((row) => (row.expense.id === id ? { ...row, ...changes } : row)) ?? null,
    );
  }
}
