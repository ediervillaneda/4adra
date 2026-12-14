import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PendingTasks,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { LoadStateComponent } from '../../../shared/load-state.component';
import { ExpensesService } from '../../../core/expenses/expenses.service';
import { Category, Expense, GroupMember, GroupSummary } from '../../../shared/api';
import { TEXTS } from '../../../shared/texts';
import { CategoriesService } from '../../../core/categories/categories.service';
import { SHEET_DIALOG } from '../../../shared/sheet';
import { formatExpenseDateTime, formatMonthYear, formatMoney } from '../../../shared/money-format';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ExpenseFilters, NO_FILTERS, filterExpenses, groupByMonth } from './expense-filters';
import { MatListModule } from '@angular/material/list';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog } from '@angular/material/dialog';
import { CreateExpenseComponent } from '../create-expense/create-expense.component';
import { ExpenseDetailComponent } from '../expense-detail/expense-detail.component';
import { canWriteExpenses } from '../../../core/groups/group-permissions';

const MAX_PARTICIPANT_AVATARS = 4;

/** Pestaña "Gastos" del detalle del grupo (historia #1 de la pieza 3). */
@Component({
  selector: 'app-expense-list',
  imports: [
    MatListModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    LoadStateComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (canWrite()) {
      <div class="expense-actions">
        <button
          mat-fab
          extended
          type="button"
          class="fab fab-center"
          data-testid="new-expense"
          (click)="openForm()"
        >
          <mat-icon>add</mat-icon>{{ texts.expenses.addTransaction }}
        </button>
      </div>
    }
    @if (expenses() === null || loadFailed()) {
      <app-load-state [failed]="loadFailed()" (retry)="load()" />
    }
    @if (expenses(); as all) {
      @if (all.length === 0) {
        <p class="empty" data-testid="expenses-empty">{{ texts.expenses.empty }}</p>
      } @else {
        <div class="toolbar">
          <button
            mat-stroked-button
            type="button"
            data-testid="toggle-filters"
            [attr.aria-expanded]="filtersOpen()"
            (click)="filtersOpen.set(!filtersOpen())"
          >
            <mat-icon>filter_list</mat-icon>{{ texts.expenses.filters }}
            @if (hasFilters()) {
              <span class="active-dot" aria-hidden="true"></span>
            }
          </button>
        </div>
        @if (filtersOpen()) {
          <section
            class="filters"
            data-testid="filters-panel"
            [attr.aria-label]="texts.expenses.filters"
          >
            <mat-form-field appearance="outline" class="wide">
              <mat-label>{{ texts.expenses.filterSearch }}</mat-label>
              <input
                matInput
                type="search"
                data-testid="filter-search"
                [value]="filters().search"
                (input)="update({ search: valueOf($event) })"
              />
            </mat-form-field>
            <div class="pair">
              <mat-form-field appearance="outline">
                <mat-label>{{ texts.expenses.filterFrom }}</mat-label>
                <input
                  matInput
                  type="date"
                  data-testid="filter-from"
                  [value]="filters().from"
                  (input)="update({ from: valueOf($event) })"
                />
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>{{ texts.expenses.filterTo }}</mat-label>
                <input
                  matInput
                  type="date"
                  data-testid="filter-to"
                  [value]="filters().to"
                  (input)="update({ to: valueOf($event) })"
                />
              </mat-form-field>
            </div>
            <mat-form-field appearance="outline" class="wide">
              <mat-label>{{ texts.expenses.filterMember }}</mat-label>
              <select
                matNativeControl
                data-testid="filter-member"
                (change)="update({ memberId: valueOf($event) })"
              >
                <option value="" [selected]="filters().memberId === ''">
                  {{ texts.expenses.anyMember }}
                </option>
                @for (member of members(); track member.userId) {
                  <option [value]="member.userId" [selected]="filters().memberId === member.userId">
                    {{ member.displayName }}
                  </option>
                }
              </select>
            </mat-form-field>
            <mat-form-field appearance="outline" class="wide">
              <mat-label>{{ texts.expenses.filterCategory }}</mat-label>
              <select
                matNativeControl
                data-testid="filter-category"
                (change)="update({ categoryId: valueOf($event) })"
              >
                <option value="" [selected]="filters().categoryId === ''">
                  {{ texts.expenses.anyCategory }}
                </option>
                @for (category of categories(); track category.id) {
                  <option [value]="category.id" [selected]="filters().categoryId === category.id">
                    {{ category.icon }} {{ category.name }}
                  </option>
                }
              </select>
            </mat-form-field>
            <div class="filter-actions">
              <button mat-button type="button" data-testid="clear-filters" (click)="clearFilters()">
                {{ texts.expenses.clearFilters }}
              </button>
              <button
                mat-button
                type="button"
                data-testid="close-filters"
                (click)="filtersOpen.set(false)"
              >
                <mat-icon>close</mat-icon>{{ texts.expenses.closeFilters }}
              </button>
            </div>
          </section>
        }
        @if (months().length === 0) {
          <p class="empty" data-testid="no-results">
            {{ texts.expenses.noResults }}
            <button
              mat-button
              type="button"
              data-testid="no-results-clear"
              (click)="clearFilters()"
            >
              {{ texts.expenses.clearFilters }}
            </button>
          </p>
        }
        <mat-nav-list class="app-rows">
          @for (month of months(); track month.month) {
            <div class="month-header" role="heading" aria-level="3" data-testid="month-header">
              <span class="month-title" data-testid="month-title">{{
                monthLabel(month.month)
              }}</span>
              <span class="month-count" data-testid="month-count">{{
                texts.expenses.monthCount(month.expenses.length)
              }}</span>
            </div>
            @for (expense of month.expenses; track expense.id) {
              <a
                mat-list-item
                class="expense-row"
                data-testid="expense-item"
                [attr.href]="'/grupos/' + group().id + '/gastos/' + expense.id"
                (click)="openExpense($event, expense.id)"
              >
                <span
                  matListItemAvatar
                  class="avatar"
                  data-testid="payer-avatar"
                  [style.background]="
                    avatarOf(expense.paidBy).photoUrl ? null : toneOf(expense.paidBy)
                  "
                >
                  @if (avatarOf(expense.paidBy); as payer) {
                    @if (payer.photoUrl) {
                      <img [src]="payer.photoUrl" alt="" referrerpolicy="no-referrer" />
                    } @else {
                      {{ payer.initial }}
                    }
                  }
                </span>
                <span matListItemTitle>
                  @if (categoryOf(expense); as category) {
                    <span
                      class="category"
                      data-testid="expense-category"
                      role="img"
                      [attr.aria-label]="category.name"
                      [attr.title]="category.name"
                      >{{ category.icon }}</span
                    >
                  }
                  <span data-testid="expense-title">{{ expense.title }}</span>
                </span>
                <span matListItemLine class="when" data-testid="expense-date">{{
                  dateOf(expense)
                }}</span>
                <span matListItemLine data-testid="expense-payer">{{ payerOf(expense) }}</span>
                <span matListItemMeta class="meta">
                  <span class="meta-inner">
                    <span class="amount" data-testid="expense-amount">{{ amountOf(expense) }}</span>
                    <span class="participants">
                      @for (userId of shownParticipants(expense); track userId) {
                        <span
                          class="avatar mini"
                          data-testid="participant-avatar"
                          [attr.title]="avatarOf(userId).name"
                          [style.background]="avatarOf(userId).photoUrl ? null : toneOf(userId)"
                        >
                          @if (avatarOf(userId).photoUrl) {
                            <img
                              [src]="avatarOf(userId).photoUrl"
                              alt=""
                              referrerpolicy="no-referrer"
                            />
                          } @else {
                            {{ avatarOf(userId).initial }}
                          }
                        </span>
                      }
                      @if (hiddenParticipants(expense); as hidden) {
                        <span class="more" data-testid="participants-more">+{{ hidden }}</span>
                      }
                    </span>
                  </span>
                </span>
              </a>
            }
          }
        </mat-nav-list>
      }
    }
  `,
  styles: `
    .empty {
      color: var(--mat-sys-on-surface-variant);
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
    .toolbar {
      display: flex;
      justify-content: flex-end;
      margin-top: 8px;
    }
    .active-dot {
      width: 8px;
      height: 8px;
      margin-left: 8px;
      border-radius: 50%;
      background: var(--mat-sys-primary);
    }
    .filters {
      display: flex;
      flex-direction: column;
      margin-top: 8px;
    }
    .filters .pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      column-gap: 12px;
    }
    .filter-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .month-header {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 16px 8px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-on-surface-variant);
    }
    .month-count {
      font: var(--mat-sys-label-medium);
    }
    /* Tres líneas (título, fecha y quién pagó): la altura por omisión de Material las recorta. */
    .expense-row {
      --mat-list-list-item-two-line-container-height: 92px;
      --mat-list-list-item-three-line-container-height: 92px;
    }
    /* Foto o inicial de una persona. */
    .avatar {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 40px;
      height: 40px;
      overflow: hidden;
      border-radius: 50%;
      color: #fff;
      font: var(--mat-sys-title-medium);
    }
    .avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .mini {
      width: 20px;
      height: 20px;
      font-size: 11px;
      line-height: 1;
      /* Se solapan un poco, como en una pila de avatares. */
      margin-left: -4px;
      box-shadow: 0 0 0 2px var(--mat-sys-surface);
    }
    .category {
      margin-right: 6px;
    }
    .when {
      font: var(--mat-sys-body-small);
    }
    /* El contenedor de Material alinea a la izquierda: se fuerza el borde derecho común. */
    .meta {
      display: block;
      text-align: right;
    }
    .meta-inner {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 6px;
    }
    .amount {
      font: var(--mat-sys-title-medium);
      color: var(--mat-sys-on-surface);
    }
    .participants {
      display: flex;
      align-items: center;
      justify-content: flex-end;
    }
    .more {
      margin-left: 4px;
      font: var(--mat-sys-label-small);
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class ExpenseListComponent implements OnInit {
  readonly group = input.required<GroupSummary>();
  readonly members = input.required<GroupMember[]>();
  /** Se registró, editó o eliminó un gasto desde un popup: el total del encabezado cambia. */
  readonly changed = output();
  private readonly dialog = inject(MatDialog);
  private readonly expensesService = inject(ExpensesService);
  private readonly categoriesService = inject(CategoriesService);
  protected readonly categories = this.categoriesService.categories;
  private readonly pendingTasks = inject(PendingTasks);
  protected readonly texts = TEXTS;
  protected readonly expenses = signal<Expense[] | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly filtersOpen = signal(false);
  protected readonly filters = signal<ExpenseFilters>(NO_FILTERS);
  protected readonly hasFilters = computed(() =>
    (Object.keys(NO_FILTERS) as (keyof ExpenseFilters)[]).some(
      (key) => this.filters()[key] !== NO_FILTERS[key],
    ),
  );
  /** Los gastos que pasan los filtros, agrupados por mes. */
  protected readonly months = computed(() =>
    groupByMonth(filterExpenses(this.expenses() ?? [], this.filters())),
  );

  ngOnInit(): void {
    // PendingTasks: whenStable (app y pruebas) espera a que lleguen los gastos.
    void this.categoriesService.load();
    this.load();
  }

  protected load(): void {
    this.loadFailed.set(false);
    void this.pendingTasks.run(async () => {
      try {
        this.expenses.set(await this.expensesService.listExpenses(this.group().id));
      } catch (error) {
        if (!(error instanceof HttpErrorResponse)) {
          throw error;
        }
        this.loadFailed.set(true);
      }
    });
  }

  /** Un clic normal abre el popup; con Ctrl, Cmd o el botón central sigue el enlace. */
  protected openExpense(event: MouseEvent, expenseId: string): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    event.preventDefault();
    if (this.canWrite()) {
      this.openForm(expenseId);
    } else {
      this.openDetail(expenseId);
    }
  }

  /** Solo lectura: rol ReadOnly o grupo archivado. */
  private openDetail(expenseId: string): void {
    this.dialog.open(ExpenseDetailComponent, {
      ...SHEET_DIALOG,
      data: { groupId: this.group().id, expenseId },
    });
  }

  /** Registrar o, con `expenseId`, ver y editar (o eliminar) ese gasto. */
  protected openForm(expenseId?: string): void {
    this.dialog
      .open<CreateExpenseComponent, { groupId: string; expenseId?: string }, boolean>(
        CreateExpenseComponent,
        {
          ...SHEET_DIALOG,
          // Un toque fuera no debe borrar lo escrito: se cierra con la X.
          disableClose: true,
          data: { groupId: this.group().id, ...(expenseId ? { expenseId } : {}) },
        },
      )
      .afterClosed()
      .subscribe((saved) => {
        if (saved) {
          this.refresh();
        }
      });
  }

  private refresh(): void {
    this.load();
    this.changed.emit();
  }

  protected canWrite(): boolean {
    return canWriteExpenses(this.group());
  }

  protected amountOf(expense: Expense): string {
    return formatMoney(expense.originalAmount, expense.currency);
  }

  protected categoryOf(expense: Expense): Category | undefined {
    return this.categories().find(({ id }) => id === expense.categoryId);
  }

  protected dateOf(expense: Expense): string {
    return formatExpenseDateTime(expense.expenseDate, expense.expenseTime);
  }

  protected monthLabel(month: string): string {
    return formatMonthYear(`${month}-01T00:00:00.000Z`);
  }

  protected update(change: Partial<ExpenseFilters>): void {
    this.filters.update((current) => ({ ...current, ...change }));
  }

  protected clearFilters(): void {
    this.filters.set(NO_FILTERS);
  }

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  /** Foto de Google o inicial de quien aparece en el gasto; quien ya salió, "?". */
  protected avatarOf(userId: string): { name: string; photoUrl: string | null; initial: string } {
    const member = this.members().find((candidate) => candidate.userId === userId);
    if (!member) {
      return { name: TEXTS.expenses.formerMember, photoUrl: null, initial: '?' };
    }
    return {
      name: member.displayName,
      photoUrl: member.photoUrl,
      initial: member.displayName.trim().charAt(0).toUpperCase(),
    };
  }

  /** Un color estable por persona para su inicial (oscuro, para que el texto blanco se lea). */
  protected toneOf(userId: string): string {
    let hash = 0;
    for (const character of userId) {
      hash = (hash * 31 + character.charCodeAt(0)) % 360;
    }
    return `hsl(${String(hash)} 45% 38%)`;
  }

  protected shownParticipants(expense: Expense): string[] {
    return expense.split.participants.slice(0, MAX_PARTICIPANT_AVATARS).map(({ userId }) => userId);
  }

  protected hiddenParticipants(expense: Expense): number {
    return Math.max(0, expense.split.participants.length - MAX_PARTICIPANT_AVATARS);
  }

  /** Quien pagó, por su nombre en el grupo; si ya no es miembro activo, "un exmiembro". */
  protected payerOf(expense: Expense): string {
    const payer = this.members().find((member) => member.userId === expense.paidBy);
    return TEXTS.expenses.paidBy(payer?.displayName ?? TEXTS.expenses.formerMember);
  }
}
