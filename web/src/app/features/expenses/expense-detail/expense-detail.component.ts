import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  PendingTasks,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DestroyRef } from '@angular/core';
import { ExpensesService } from '../../../core/expenses/expenses.service';
import { GroupNotFoundError, GroupsService } from '../../../core/groups/groups.service';
import { Expense, GroupMember } from '../../../shared/api';
import { formatExpenseDateTime, formatMoney } from '../../../shared/money-format';
import { TEXTS } from '../../../shared/texts';
import { LoadStateComponent } from '../../../shared/load-state.component';
import { confirmDeleteExpense } from '../confirm-delete-expense';
import { CategoriesService } from '../../../core/categories/categories.service';
import { SHEET_STYLES } from '../../../shared/sheet';

interface ExpenseDetail {
  title: string;
  amount: string;
  meta: string;
  categoryId: string | null;
  payer: { name: string; photoUrl: string | null };
  description: string | null;
  shares: {
    userId: string;
    name: string;
    photoUrl: string | null;
    amount: string;
    percentage: string | null;
    shares: string | null;
    /** Solo en un reparto combinado: la parte es un importe fijo, no un porcentaje del saldo. */
    fixed: boolean;
  }[];
}

type DetailState =
  | { status: 'loading' }
  | { status: 'content'; detail: ExpenseDetail; canEdit: boolean; version: number }
  | { status: 'notFound' }
  | { status: 'error' };

/** Cómo se cerró el popup de detalle si se eliminó el gasto. */
export type ExpenseDetailResult = 'deleted';

/** Detalle de un gasto (historia #4 de la pieza 3): quién pagó y cuánto le toca a cada uno. */
@Component({
  selector: 'app-expense-detail',
  imports: [LoadStateComponent, RouterLink, MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let current = state();
    <header class="sheet-header">
      <h1>
        @switch (current.status) {
          @case ('content') {
            {{ current.detail.title }}
          }
          @case ('notFound') {
            {{ texts.expenses.notFoundTitle }}
          }
        }
      </h1>
      @if (dialogRef) {
        <button
          mat-icon-button
          type="button"
          data-testid="close-expense"
          [attr.aria-label]="texts.expenses.backToGroup"
          (click)="dialogRef.close()"
        >
          <mat-icon>close</mat-icon>
        </button>
      } @else {
        <a
          mat-icon-button
          [routerLink]="['/grupos', groupId]"
          [attr.aria-label]="texts.expenses.backToGroup"
        >
          <mat-icon>close</mat-icon>
        </a>
      }
    </header>
    @switch (current.status) {
      @case ('loading') {
        <p>{{ texts.loading }}</p>
      }
      @case ('content') {
        <div class="person">
          <span class="avatar" aria-hidden="true">
            @if (current.detail.payer.photoUrl; as photo) {
              <img [src]="photo" alt="" referrerpolicy="no-referrer" />
            } @else {
              {{ current.detail.payer.name.charAt(0) }}
            }
          </span>
          <span class="label" data-testid="detail-meta">{{ current.detail.meta }}</span>
        </div>
        @if (category(); as category) {
          <p class="label" data-testid="detail-category">{{ category.icon }} {{ category.name }}</p>
        }
        <div class="amount-row">
          <p class="total" data-testid="detail-amount">{{ current.detail.amount }}</p>
        </div>
        <h2 class="label">{{ texts.expenses.shares }}</h2>
        <div class="participants">
          @for (share of current.detail.shares; track share.userId) {
            <div class="participant" data-testid="share">
              <span class="avatar" aria-hidden="true">
                @if (share.photoUrl) {
                  <img [src]="share.photoUrl" alt="" referrerpolicy="no-referrer" />
                } @else {
                  {{ share.name.charAt(0) }}
                }
              </span>
              <span class="who">
                <span data-testid="share-name">{{ share.name }}</span>
                @if (share.percentage; as percentage) {
                  <span class="label" data-testid="share-percentage">{{ percentage }}</span>
                }
                @if (share.shares; as shares) {
                  <span class="label" data-testid="share-count">{{ shares }}</span>
                }
                @if (share.fixed) {
                  <span class="label" data-testid="share-fixed">{{
                    texts.expenses.fixedShare
                  }}</span>
                }
              </span>
              <span data-testid="share-amount">{{ share.amount }}</span>
            </div>
          }
        </div>
        @if (current.detail.description; as description) {
          <p data-testid="detail-description">{{ description }}</p>
        }
        @if (current.canEdit) {
          <div class="actions">
            @if (!dialogRef) {
              <a
                mat-flat-button
                class="save"
                [routerLink]="['/grupos', groupId, 'gastos', expenseId, 'editar']"
              >
                {{ texts.expenses.edit }}
              </a>
            }
            <button
              mat-button
              class="danger"
              type="button"
              data-testid="delete-expense"
              (click)="openDelete(current.version)"
            >
              {{ texts.expenses.delete }}
            </button>
          </div>
        }
      }
      @case ('error') {
        <app-load-state data-testid="detail-error" [failed]="true" (retry)="retry()" />
      }
    }
  `,
  styles: [
    SHEET_STYLES,
    `
      .total {
        margin: 16px 0;
        font: var(--mat-sys-display-medium);
      }
      h2 {
        margin: 0 0 8px;
      }
      .who {
        display: flex;
        flex-direction: column;
        flex: 1;
      }
      .actions {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin-top: 24px;
      }
      .danger {
        --mat-button-text-label-text-color: var(--mat-sys-error);
        --mat-button-text-state-layer-color: var(--mat-sys-error);
      }
    `,
  ],
  host: { '[class.in-dialog]': 'dialogRef !== null' },
})
export class ExpenseDetailComponent implements OnInit {
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly groupsService = inject(GroupsService);
  private readonly expensesService = inject(ExpensesService);
  private readonly categoriesService = inject(CategoriesService);
  private readonly params = inject(ActivatedRoute).snapshot.paramMap;
  protected readonly dialogRef = inject<MatDialogRef<ExpenseDetailComponent, ExpenseDetailResult>>(
    MatDialogRef,
    { optional: true },
  );
  private readonly dialogData = inject<{ groupId: string; expenseId: string } | null>(
    MAT_DIALOG_DATA,
    { optional: true },
  );
  protected readonly groupId = this.dialogData?.groupId ?? this.params.get('groupId') ?? '';
  protected readonly expenseId = this.dialogData?.expenseId ?? this.params.get('expenseId') ?? '';
  protected readonly texts = TEXTS;
  protected readonly state = signal<DetailState>({ status: 'loading' });

  protected readonly category = computed(() => {
    const current = this.state();
    return current.status === 'content'
      ? this.categoriesService.categories().find(({ id }) => id === current.detail.categoryId)
      : undefined;
  });

  ngOnInit(): void {
    void this.categoriesService.load();
    // PendingTasks: whenStable (app y pruebas) espera a que llegue el gasto.
    void this.pendingTasks.run(() => this.load());
  }

  protected openDelete(version: number): void {
    confirmDeleteExpense(this.dialog, this.expensesService, {
      groupId: this.groupId,
      expenseId: this.expenseId,
      version,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((deleted) => {
        if (deleted !== true) {
          return;
        }
        if (this.dialogRef) {
          this.dialogRef.close('deleted');
        } else {
          void this.pendingTasks.run(() => this.router.navigate(['/grupos', this.groupId]));
        }
      });
  }

  protected retry(): void {
    this.state.set({ status: 'loading' });
    void this.pendingTasks.run(() => this.load());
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
        version: expense.resourceVersion,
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
  const photoOf = (userId: string): string | null =>
    members.find((member) => member.userId === userId)?.photoUrl ?? null;
  const order = members.map(({ userId }) => userId);
  const positionOf = (userId: string): number => {
    const index = order.indexOf(userId);
    return index === -1 ? order.length : index;
  };
  return {
    title: expense.title,
    amount: formatMoney(expense.originalAmount, expense.currency),
    meta: `${formatExpenseDateTime(expense.expenseDate, expense.expenseTime)} · ${TEXTS.expenses.paidBy(nameOf(expense.paidBy))}`,
    payer: { name: nameOf(expense.paidBy), photoUrl: photoOf(expense.paidBy) },
    categoryId: expense.categoryId,
    description: expense.description,
    // En el orden de la lista de miembros; los exmiembros, al final.
    shares: [...expense.split.participants]
      .sort((left, right) => positionOf(left.userId) - positionOf(right.userId))
      .map(({ userId, amount, percentage, shares }) => ({
        userId,
        name: nameOf(userId),
        photoUrl: photoOf(userId),
        amount: formatMoney(amount, expense.currency),
        percentage: percentage ? TEXTS.expenses.percent(percentage) : null,
        shares: shares === undefined ? null : TEXTS.expenses.shareCount(shares),
        fixed: expense.split.type === 'CUSTOM' && !percentage,
      })),
  };
}
