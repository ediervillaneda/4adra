import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PendingTasks,
  inject,
  input,
  signal,
} from '@angular/core';
import { ExpensesService } from '../../../core/expenses/expenses.service';
import { Expense, GroupMember, GroupSummary } from '../../../shared/api';
import { TEXTS } from '../../../shared/texts';
import { formatExpenseDate, formatMoney } from '../../../shared/money-format';
import { MatListModule } from '@angular/material/list';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { canWriteExpenses } from '../../../core/groups/group-permissions';

/** Pestaña "Gastos" del detalle del grupo (historia #1 de la pieza 3). */
@Component({
  selector: 'app-expense-list',
  imports: [MatListModule, MatButtonModule, MatIconModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (canWrite()) {
      <div class="expense-actions">
        <a
          mat-fab
          extended
          class="fab"
          data-testid="new-expense"
          [routerLink]="['/grupos', group().id, 'gastos', 'nuevo']"
          ><mat-icon>add</mat-icon>{{ texts.expenses.create }}</a
        >
        <a
          mat-button
          data-testid="deleted-expenses"
          [routerLink]="['/grupos', group().id, 'gastos', 'eliminados']"
        >
          {{ texts.expenses.deletedTitle }}
        </a>
      </div>
    }
    @if (expenses(); as expenses) {
      @if (expenses.length === 0) {
        <p class="empty" data-testid="expenses-empty">{{ texts.expenses.empty }}</p>
      } @else {
        <mat-nav-list class="app-rows">
          @for (expense of expenses; track expense.id) {
            <a
              mat-list-item
              data-testid="expense-item"
              [routerLink]="['/grupos', group().id, 'gastos', expense.id]"
            >
              @let date = dateOf(expense).split(' ');
              <span matListItemIcon class="date" data-testid="expense-date"
                ><span class="day">{{ date[0] }}</span
                >&ngsp;<span>{{ date[1] }}</span
                >&ngsp;<span>{{ date[2] }}</span></span
              >
              <span matListItemTitle data-testid="expense-title">{{ expense.title }}</span>
              <span matListItemLine data-testid="expense-payer">{{ payerOf(expense) }}</span>
              <span matListItemMeta>
                <span class="amount" data-testid="expense-amount">{{ amountOf(expense) }}</span>
              </span>
            </a>
          }
        </mat-nav-list>
      }
    }
  `,
  styles: `
    .empty {
      color: var(--mat-sys-on-surface-variant);
    }
    .date {
      display: flex;
      flex-direction: column;
      align-items: center;
      width: 40px;
      height: auto;
      font: var(--mat-sys-body-small);
      line-height: 1.15;
    }
    .day {
      font: var(--mat-sys-title-large);
      color: var(--mat-sys-on-surface);
    }
    mat-nav-list {
      /* Deja ver la última fila por encima del botón flotante. */
      padding-bottom: 80px;
    }
    .expense-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-top: 16px;
    }
    .amount {
      font: var(--mat-sys-title-medium);
      color: var(--mat-sys-on-surface);
    }
  `,
})
export class ExpenseListComponent implements OnInit {
  readonly group = input.required<GroupSummary>();
  readonly members = input.required<GroupMember[]>();
  private readonly expensesService = inject(ExpensesService);
  private readonly pendingTasks = inject(PendingTasks);
  protected readonly texts = TEXTS;
  protected readonly expenses = signal<Expense[] | null>(null);

  ngOnInit(): void {
    // PendingTasks: whenStable (app y pruebas) espera a que lleguen los gastos.
    void this.pendingTasks.run(async () => {
      this.expenses.set(await this.expensesService.listExpenses(this.group().id));
    });
  }

  protected canWrite(): boolean {
    return canWriteExpenses(this.group());
  }

  protected amountOf(expense: Expense): string {
    return formatMoney(expense.originalAmount, expense.currency);
  }

  protected dateOf(expense: Expense): string {
    return formatExpenseDate(expense.expenseDate);
  }

  /** Quien pagó, por su nombre en el grupo; si ya no es miembro activo, "un exmiembro". */
  protected payerOf(expense: Expense): string {
    const payer = this.members().find((member) => member.userId === expense.paidBy);
    return TEXTS.expenses.paidBy(payer?.displayName ?? TEXTS.expenses.formerMember);
  }
}
