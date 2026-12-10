import { ChangeDetectionStrategy, Component, PendingTasks, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatListModule } from '@angular/material/list';
import { ExpensesService } from '../../../core/expenses/expenses.service';
import { GroupNotFoundError, GroupsService } from '../../../core/groups/groups.service';
import { Expense, GroupMember } from '../../../shared/api';
import { formatExpenseDate, formatMoney } from '../../../shared/money-format';
import { TEXTS } from '../../../shared/texts';

interface ExpenseDetail {
  title: string;
  amount: string;
  meta: string;
  description: string | null;
  shares: {
    userId: string;
    name: string;
    amount: string;
    percentage: string | null;
    shares: string | null;
  }[];
}

type DetailState =
  | { status: 'loading' }
  | { status: 'content'; detail: ExpenseDetail; canEdit: boolean }
  | { status: 'notFound' }
  | { status: 'error' };

/** Detalle de un gasto (historia #4 de la pieza 3): quién pagó y cuánto le toca a cada uno. */
@Component({
  selector: 'app-expense-detail',
  imports: [RouterLink, MatButtonModule, MatListModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let current = state();
    @switch (current.status) {
      @case ('loading') {
        <p>{{ texts.loading }}</p>
      }
      @case ('content') {
        <h1>{{ current.detail.title }}</h1>
        <p class="amount" data-testid="detail-amount">{{ current.detail.amount }}</p>
        <p class="hint" data-testid="detail-meta">{{ current.detail.meta }}</p>
        @if (current.detail.description; as description) {
          <p data-testid="detail-description">{{ description }}</p>
        }
        <h2>{{ texts.expenses.shares }}</h2>
        <mat-list>
          @for (share of current.detail.shares; track share.userId) {
            <mat-list-item data-testid="share">
              <span matListItemTitle data-testid="share-name">{{ share.name }}</span>
              @if (share.percentage; as percentage) {
                <span matListItemLine data-testid="share-percentage">{{ percentage }}</span>
              }
              @if (share.shares; as shares) {
                <span matListItemLine data-testid="share-count">{{ shares }}</span>
              }
              <span matListItemMeta>
                <span class="share-amount" data-testid="share-amount">{{ share.amount }}</span>
              </span>
            </mat-list-item>
          }
        </mat-list>
        @if (current.canEdit) {
          <a mat-button [routerLink]="['/grupos', groupId, 'gastos', expenseId, 'editar']">
            {{ texts.expenses.edit }}
          </a>
        }
      }
      @case ('notFound') {
        <h1>{{ texts.expenses.notFoundTitle }}</h1>
      }
      @case ('error') {
        <p data-testid="detail-error" role="alert">{{ texts.errors.generic }}</p>
      }
    }
    @if (current.status !== 'loading') {
      <a mat-button [routerLink]="['/grupos', groupId]">{{ texts.expenses.backToGroup }}</a>
    }
  `,
  styles: `
    h1 {
      font: var(--mat-sys-headline-medium);
    }
    h2 {
      font: var(--mat-sys-title-medium);
    }
    .amount {
      font: var(--mat-sys-headline-small);
      margin: 0;
    }
    .hint {
      color: var(--mat-sys-on-surface-variant);
    }
    mat-list {
      max-width: 560px;
    }
    .share-amount {
      font: var(--mat-sys-title-medium);
      color: var(--mat-sys-on-surface);
    }
  `,
})
export class ExpenseDetailComponent {
  private readonly groupsService = inject(GroupsService);
  private readonly expensesService = inject(ExpensesService);
  private readonly params = inject(ActivatedRoute).snapshot.paramMap;
  protected readonly groupId = this.params.get('groupId') ?? '';
  protected readonly expenseId = this.params.get('expenseId') ?? '';
  protected readonly texts = TEXTS;
  protected readonly state = signal<DetailState>({ status: 'loading' });

  constructor() {
    // PendingTasks: whenStable (app y pruebas) espera a que llegue el gasto.
    void inject(PendingTasks).run(() => this.load());
  }

  private async load(): Promise<void> {
    try {
      const [members, expense, group] = await Promise.all([
        this.groupsService.listMembers(this.groupId),
        this.expensesService.getExpense(this.groupId, this.expenseId),
        this.groupsService.getGroup(this.groupId),
      ]);
      this.state.set({
        status: 'content',
        detail: toDetail(expense, members),
        canEdit:
          expense.status === 'ACTIVE' && group.status === 'ACTIVE' && group.role !== 'READ_ONLY',
      });
    } catch (error) {
      // Grupo ajeno o inexistente: `listMembers` lo traduce a su propio error.
      if (error instanceof GroupNotFoundError) {
        this.state.set({ status: 'notFound' });
        return;
      }
      // Cualquier otro error que no sea HTTP es un defecto y se relanza.
      if (!(error instanceof HttpErrorResponse)) {
        throw error;
      }
      this.state.set({ status: error.status === 404 ? 'notFound' : 'error' });
    }
  }
}

function toDetail(expense: Expense, members: GroupMember[]): ExpenseDetail {
  const nameOf = (userId: string): string =>
    members.find((member) => member.userId === userId)?.displayName ?? TEXTS.expenses.formerMember;
  const order = members.map(({ userId }) => userId);
  const positionOf = (userId: string): number => {
    const index = order.indexOf(userId);
    return index === -1 ? order.length : index;
  };
  return {
    title: expense.title,
    amount: formatMoney(expense.originalAmount, expense.currency),
    meta: `${formatExpenseDate(expense.expenseDate)} · ${TEXTS.expenses.paidBy(nameOf(expense.paidBy))}`,
    description: expense.description,
    // En el orden de la lista de miembros; los exmiembros, al final.
    shares: [...expense.split.participants]
      .sort((left, right) => positionOf(left.userId) - positionOf(right.userId))
      .map(({ userId, amount, percentage, shares }) => ({
        userId,
        name: nameOf(userId),
        amount: formatMoney(amount, expense.currency),
        percentage: percentage ? TEXTS.expenses.percent(percentage) : null,
        shares: shares === undefined ? null : TEXTS.expenses.shareCount(shares),
      })),
  };
}
