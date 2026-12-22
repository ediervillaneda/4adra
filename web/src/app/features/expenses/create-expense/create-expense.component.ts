import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  PendingTasks,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { merge } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { ExpenseValidationError, ExpensesService } from '../../../core/expenses/expenses.service';
import { GroupNotFoundError, GroupsService } from '../../../core/groups/groups.service';
import { CurrentProfileStore } from '../../../core/profile/current-profile.store';
import {
  ApiErrorEnvelope,
  Category,
  Expense,
  GroupSummary,
  NewExpenseRequest,
  SplitType,
} from '../../../shared/api';
import { TEXTS } from '../../../shared/texts';
import { confirmDeleteExpense } from '../confirm-delete-expense';
import { CategoriesService } from '../../../core/categories/categories.service';
import { ToastService } from '../../../shared/toast.service';
import { SHEET_STYLES } from '../../../shared/sheet';
import { formatMoney } from '../../../shared/money-format';
import { percentRemainder, SplitRemainder, splitRemainder } from '../../../shared/split-remainder';

interface ExpensePerson {
  userId: string;
  displayName: string;
  photoUrl?: string | null;
}

/** Reparto combinado: lo que escribe una persona es un importe fijo o un porcentaje. */
type CustomKind = 'FIXED' | 'PERCENT';

/** Formulario compartido para registrar o editar un gasto. El backend calcula el reparto. */

@Component({
  selector: 'app-create-expense',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    MatMenuModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="sheet-header">
      <h1>{{ expenseId ? texts.expenses.editTitle : texts.expenses.createTitle }}</h1>
      @if (dialogRef) {
        <button
          mat-icon-button
          type="button"
          data-testid="close-expense"
          [attr.aria-label]="texts.expenses.cancel"
          (click)="dialogRef.close()"
        >
          <mat-icon>close</mat-icon>
        </button>
      } @else {
        <a mat-icon-button [routerLink]="returnRoute" [attr.aria-label]="texts.expenses.cancel">
          <mat-icon>close</mat-icon>
        </a>
      }
    </header>
    @if (loaded(); as loaded) {
      <form [formGroup]="form" (ngSubmit)="submit(loaded.group, loaded.members)">
        <label class="field">
          <span class="label">{{ texts.expenses.payerQuestion }}</span>
          <span class="person">
            <span class="avatar" aria-hidden="true">
              @if (payerOf(loaded.members); as payer) {
                @if (payer.photoUrl) {
                  <img [src]="payer.photoUrl" alt="" referrerpolicy="no-referrer" />
                } @else {
                  {{ payer.displayName.charAt(0) }}
                }
              }
            </span>
            <select formControlName="paidBy" required>
              @for (member of loaded.members; track member.userId) {
                <option [value]="member.userId">{{ member.displayName }}</option>
              }
            </select>
            <span aria-hidden="true">{{ texts.expenses.payerSuffix }}</span>
          </span>
        </label>

        <div class="amount-row">
          <input
            class="amount"
            formControlName="amount"
            inputmode="decimal"
            placeholder="0"
            required
            [attr.aria-label]="texts.expenses.amount"
          />
          <span class="currency">{{ loaded.group.defaultCurrency }}</span>
        </div>
        @if (serverError('amount'); as error) {
          <p class="error" data-error="amount" role="alert">{{ error }}</p>
        }

        <fieldset class="participants">
          <legend>{{ texts.expenses.participants }}</legend>
          <select
            class="split"
            formControlName="splitType"
            [attr.aria-label]="texts.expenses.splitType"
          >
            <option value="EQUAL">{{ texts.expenses.splitEqual }}</option>
            <option value="EXACT_AMOUNT">{{ texts.expenses.splitExact }}</option>
            <option value="PERCENTAGE">{{ texts.expenses.splitPercentage }}</option>
            <option value="SHARES">{{ texts.expenses.splitShares }}</option>
            <option value="CUSTOM">{{ texts.expenses.splitCustom }}</option>
          </select>
          @for (member of loaded.members; track member.userId) {
            <div class="participant">
              <span class="avatar" aria-hidden="true">
                @if (member.photoUrl) {
                  <img [src]="member.photoUrl" alt="" referrerpolicy="no-referrer" />
                } @else {
                  {{ member.displayName.charAt(0) }}
                }
              </span>
              <mat-checkbox
                data-testid="participant"
                labelPosition="before"
                [checked]="isParticipant(member.userId)"
                (change)="toggleParticipant(member.userId, $event.checked)"
              >
                <span class="who">
                  <span>{{ member.displayName }}</span>
                  @if (savedShare(member.userId, loaded.group); as share) {
                    <span class="label" data-testid="saved-share">{{ share }}</span>
                  }
                </span>
              </mat-checkbox>
              @if (form.controls.splitType.value === 'CUSTOM' && isParticipant(member.userId)) {
                <select
                  class="kind"
                  [attr.aria-label]="texts.expenses.customKind(member.displayName)"
                  [value]="kindOf(member.userId)"
                  (change)="setKind(member.userId, $any($event.target).value)"
                >
                  <option value="FIXED">{{ texts.expenses.customFixed }}</option>
                  <option value="PERCENT">{{ texts.expenses.customPercent }}</option>
                </select>
              }
              @if (needsValue() && isParticipant(member.userId)) {
                <input
                  class="exact"
                  [attr.inputmode]="
                    form.controls.splitType.value === 'SHARES' ? 'numeric' : 'decimal'
                  "
                  [attr.aria-label]="inputLabel(member.userId, member.displayName)"
                  [value]="valueOf(member.userId)"
                  (input)="setValue(member.userId, $any($event.target).value)"
                />
              }
            </div>
          }
          @if (remainder(loaded.group); as remainder) {
            <p class="hint" data-testid="remainder" aria-live="polite">{{ remainder }}</p>
          }
          @if (participantsError(); as error) {
            <p class="error" data-testid="participants-error" role="alert">{{ error }}</p>
          }
        </fieldset>

        <div class="field">
          <label class="label" for="expense-title">{{ texts.expenses.title }}</label>
          <span class="titled">
            <button
              type="button"
              class="category"
              data-testid="category"
              [matMenuTriggerFor]="categoryMenu"
              [attr.aria-label]="texts.expenses.categoryButton(selectedCategory()?.name)"
            >
              <span aria-hidden="true">{{ selectedCategory()?.icon ?? '∅' }}</span>
              <mat-icon aria-hidden="true">arrow_drop_down</mat-icon>
            </button>
            <input id="expense-title" formControlName="title" maxlength="120" required />
          </span>
        </div>
        <mat-menu #categoryMenu="matMenu">
          <button
            mat-menu-item
            type="button"
            role="menuitemradio"
            [attr.aria-checked]="!selectedCategory()"
            (click)="chooseCategory('')"
          >
            <span class="option"
              >∅ {{ texts.expenses.noCategory }}
              @if (!selectedCategory()) {
                <mat-icon>check</mat-icon>
              }
            </span>
          </button>
          @for (category of categories(); track category.id) {
            <button
              mat-menu-item
              type="button"
              role="menuitemradio"
              [attr.aria-checked]="selectedCategory()?.id === category.id"
              (click)="chooseCategory(category.id)"
            >
              <span class="option"
                >{{ category.icon }} {{ category.name }}
                @if (selectedCategory()?.id === category.id) {
                  <mat-icon>check</mat-icon>
                }
              </span>
            </button>
          }
        </mat-menu>
        @if (serverError('categoryId'); as error) {
          <p class="error" role="alert">{{ error }}</p>
        }
        @if (serverError('title'); as error) {
          <p class="error" data-error="title" role="alert">{{ error }}</p>
        }
        <label class="field">
          <span class="label">{{ texts.expenses.description }}</span>
          <textarea formControlName="description" maxlength="500" rows="1"></textarea>
        </label>
        @if (serverError('description'); as error) {
          <p class="error" role="alert">{{ error }}</p>
        }
        <div class="when">
          <label class="field">
            <span class="label">{{ texts.expenses.expenseDate }}</span>
            <input type="date" formControlName="expenseDate" required />
          </label>
          <label class="field">
            <span class="label">{{ texts.expenses.expenseTime }}</span>
            <input type="time" formControlName="expenseTime" />
          </label>
        </div>
        @if (serverError('expenseDate') ?? serverError('expenseTime'); as error) {
          <p class="error" role="alert">{{ error }}</p>
        }
        @if (saveError(); as error) {
          <p class="error" data-testid="form-error" role="alert">{{ error }}</p>
        }
        @if (dialogRef && expenseId) {
          <button
            mat-button
            class="danger"
            type="button"
            data-testid="delete-expense"
            (click)="openDelete()"
          >
            {{ texts.expenses.delete }}
          </button>
        }
        <button mat-flat-button class="save" type="submit" [disabled]="saving() || stale()">
          {{ texts.expenses.save }}
        </button>
      </form>
    } @else if (loadError(); as error) {
      <p role="alert">{{ error }}</p>
    } @else {
      <p>{{ texts.loading }}</p>
    }
  `,
  styles: [
    SHEET_STYLES,
    `
      .titled {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .titled input {
        flex: 1;
      }
      .category {
        display: inline-flex;
        align-items: center;
        padding: 6px 0;
        border: 0;
        background: transparent;
        color: var(--mat-sys-on-surface);
        font: var(--mat-sys-body-large);
        cursor: pointer;
      }
      .option {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
      }
      .option mat-icon {
        margin: 0;
      }
    `,
  ],
  host: { '[class.in-dialog]': 'dialogRef !== null' },
})
export class CreateExpenseComponent implements OnInit {
  private readonly groupsService = inject(GroupsService);
  private readonly expensesService = inject(ExpensesService);
  private readonly toast = inject(ToastService);
  private readonly categoriesService = inject(CategoriesService);
  protected readonly categories = this.categoriesService.categories;
  private readonly currentProfile = inject(CurrentProfileStore);
  private readonly router = inject(Router);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly params = inject(ActivatedRoute).snapshot.paramMap;
  /** Presente cuando el formulario se abre como popup desde la lista de gastos. */
  protected readonly dialogRef = inject<MatDialogRef<CreateExpenseComponent, boolean>>(
    MatDialogRef,
    { optional: true },
  );
  private readonly dialogData = inject<{ groupId: string; expenseId?: string } | null>(
    MAT_DIALOG_DATA,
    {
      optional: true,
    },
  );
  private readonly groupId = this.dialogData?.groupId ?? this.params.get('groupId') ?? '';
  protected readonly expenseId = this.dialogData?.expenseId ?? this.params.get('expenseId');
  protected readonly returnRoute = this.expenseId
    ? ['/grupos', this.groupId, 'gastos', this.expenseId]
    : ['/grupos', this.groupId];
  private editedExpense: Expense | null = null;
  private readonly dialog = inject(MatDialog);
  /** Los montos guardados dejan de valer en cuanto cambia algo del reparto. */
  private readonly sharesStale = signal(true);
  protected readonly texts = TEXTS;
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly stale = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly loaded = signal<{ group: GroupSummary; members: ExpensePerson[] } | null>(
    null,
  );

  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    amount: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    expenseDate: new FormControl(todayInLocalTime(), {
      nonNullable: true,
      validators: [Validators.required],
    }),
    // La hora del registro por omisión; se puede cambiar o borrar (un gasto sin hora es válido).
    expenseTime: new FormControl(nowInLocalTime(), { nonNullable: true }),
    description: new FormControl('', { nonNullable: true }),
    categoryId: new FormControl('', { nonNullable: true }),
    paidBy: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    participants: new FormControl<string[]>([], {
      nonNullable: true,
      validators: [Validators.required],
    }),
    splitType: new FormControl<SplitType>('EQUAL', { nonNullable: true }),
    /** Lo escrito para cada persona, por `userId`. */
    exactAmounts: new FormControl<Record<string, string>>({}, { nonNullable: true }),
    percentages: new FormControl<Record<string, string>>({}, { nonNullable: true }),
    shareCounts: new FormControl<Record<string, string>>({}, { nonNullable: true }),
    /** Reparto combinado: lo escrito y si cada persona tiene un importe fijo o un porcentaje. */
    customValues: new FormControl<Record<string, string>>({}, { nonNullable: true }),
    customKinds: new FormControl<Record<string, CustomKind>>({}, { nonNullable: true }),
  });

  /**
   * Una clave por contenido: un reintento sin cambios (red caída, doble toque) repite la clave y el
   * backend devuelve el mismo gasto; si el usuario edita algo, es otro pedido y lleva otra clave.
   */
  private idempotencyKey = crypto.randomUUID();

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.idempotencyKey = crypto.randomUUID();
    });
    // El "ya no es miembro" puede ser por el pagador: al cambiarlo, el rechazo deja de aplicar.
    // Lo mismo si cambia el total, cómo se reparte o algún monto.
    const {
      paidBy,
      amount,
      splitType,
      exactAmounts,
      percentages,
      shareCounts,
      customValues,
      customKinds,
    } = this.form.controls;
    merge(
      paidBy.valueChanges,
      amount.valueChanges,
      splitType.valueChanges,
      exactAmounts.valueChanges,
      percentages.valueChanges,
      shareCounts.valueChanges,
      customValues.valueChanges,
      customKinds.valueChanges,
      this.form.controls.participants.valueChanges,
    )
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.sharesStale.set(true);
        this.form.controls.participants.updateValueAndValidity({ emitEvent: false });
      });
  }

  ngOnInit(): void {
    void this.categoriesService.load();
    void this.pendingTasks.run(() => this.load());
  }

  private async load(): Promise<void> {
    try {
      const [group, members, expense] = await Promise.all([
        this.groupsService.getGroup(this.groupId),
        this.groupsService.listMembers(this.groupId),
        this.expenseId ? this.expensesService.getExpense(this.groupId, this.expenseId) : null,
        this.expenseId ? null : this.currentProfile.load(),
      ]);
      if (expense && (group.status === 'ARCHIVED' || group.role === 'READ_ONLY')) {
        this.loadError.set(
          group.status === 'ARCHIVED'
            ? TEXTS.expenses.saveErrors['GROUP_ARCHIVED']
            : TEXTS.expenses.editPermissionDenied,
        );
        return;
      }
      const people: ExpensePerson[] = [...members];
      if (expense) {
        this.editedExpense = expense;
        this.prefill(expense);
        this.sharesStale.set(false);
        const historical = new Set([
          expense.paidBy,
          ...expense.split.participants.map(({ userId }) => userId),
        ]);
        const formerMembers = [...historical]
          .filter((userId) => !members.some((member) => member.userId === userId))
          .sort((left, right) => (left < right ? -1 : Number(left > right)));
        for (const [index, userId] of formerMembers.entries()) {
          people.push({
            userId,
            displayName:
              formerMembers.length === 1
                ? TEXTS.expenses.formerMember
                : TEXTS.expenses.numberedFormerMember(index + 1),
          });
        }
      } else {
        this.form.patchValue({
          paidBy: this.currentProfile.profile()?.id ?? '',
          participants: members.map(({ userId }) => userId),
        });
      }
      this.loaded.set({ group, members: people });
    } catch (error) {
      if (error instanceof GroupNotFoundError) {
        this.loadError.set(TEXTS.expenses.saveErrors['GROUP_NOT_FOUND']);
      } else if (error instanceof HttpErrorResponse) {
        this.loadError.set(
          error.status === 404 ? TEXTS.expenses.notFoundTitle : TEXTS.errors.generic,
        );
      } else {
        throw error;
      }
    }
  }

  private prefill(expense: Expense): void {
    const { type, participants } = expense.split;
    this.form.patchValue({
      title: expense.title,
      description: expense.description ?? '',
      categoryId: expense.categoryId ?? '',
      amount: expense.originalAmount,
      paidBy: expense.paidBy,
      expenseDate: expense.expenseDate.slice(0, 10),
      expenseTime: expense.expenseTime ?? '',
      splitType: type,
      participants: participants.map(({ userId }) => userId),
      exactAmounts:
        type === 'EXACT_AMOUNT'
          ? Object.fromEntries(participants.map(({ userId, amount }) => [userId, amount]))
          : {},
      percentages: Object.fromEntries(
        participants.map(({ userId, percentage }) => [userId, percentage ?? '']),
      ),
      shareCounts: Object.fromEntries(
        participants.map(({ userId, shares }) => [userId, shares?.toString() ?? '']),
      ),
      // En un gasto combinado, quien trae porcentaje lo tiene por porcentaje y el resto, fijo.
      customKinds:
        type === 'CUSTOM'
          ? Object.fromEntries(
              participants.map(({ userId, percentage }) => [
                userId,
                percentage ? 'PERCENT' : 'FIXED',
              ]),
            )
          : {},
      customValues:
        type === 'CUSTOM'
          ? Object.fromEntries(
              participants.map(({ userId, amount, percentage }) => [userId, percentage ?? amount]),
            )
          : {},
    });
  }

  /** El rechazo del backend para ese campo, ya en español. */
  protected serverError(field: keyof typeof this.form.controls): string | null {
    const server: unknown = this.form.controls[field].errors?.['server'];
    return typeof server === 'string' ? server : null;
  }

  protected selectedCategory(): Category | undefined {
    return this.categories().find(({ id }) => id === this.form.controls.categoryId.value);
  }

  protected chooseCategory(categoryId: string): void {
    this.form.controls.categoryId.setValue(categoryId);
  }

  protected payerOf(members: ExpensePerson[]): ExpensePerson | undefined {
    return members.find(({ userId }) => userId === this.form.controls.paidBy.value);
  }

  /** Lo que el servidor calculó al guardar; la web no calcula repartos. */
  protected savedShare(userId: string, group: GroupSummary): string | null {
    const share = this.editedExpense?.split.participants.find((entry) => entry.userId === userId);
    return share && !this.sharesStale() ? formatMoney(share.amount, group.defaultCurrency) : null;
  }

  protected openDelete(): void {
    const expense = this.editedExpense;
    if (!expense) {
      return;
    }
    confirmDeleteExpense(this.dialog, this.expensesService, {
      groupId: this.groupId,
      expenseId: expense.id,
      version: expense.resourceVersion,
    }).subscribe((deleted) => {
      if (deleted) {
        this.dialogRef?.close(true);
      }
    });
  }

  protected isParticipant(userId: string): boolean {
    return this.form.controls.participants.value.includes(userId);
  }

  protected toggleParticipant(userId: string, checked: boolean): void {
    const control = this.form.controls.participants;
    control.setValue(
      checked ? [...control.value, userId] : control.value.filter((id) => id !== userId),
    );
    control.markAsTouched();
  }

  /** Cada reparto distinto de partes iguales pide un dato por persona. */
  protected needsValue(): boolean {
    return this.form.controls.splitType.value !== 'EQUAL';
  }

  protected inputLabel(userId: string, name: string): string {
    switch (this.form.controls.splitType.value) {
      case 'CUSTOM':
        return this.kindOf(userId) === 'PERCENT'
          ? TEXTS.expenses.percentageOf(name)
          : TEXTS.expenses.amountOf(name);
      case 'SHARES':
        return TEXTS.expenses.sharesOf(name);
      case 'PERCENTAGE':
        return TEXTS.expenses.percentageOf(name);
      default:
        return TEXTS.expenses.amountOf(name);
    }
  }

  /** En el reparto combinado cada persona tiene un importe fijo salvo que se elija un porcentaje. */
  protected kindOf(userId: string): CustomKind {
    return this.form.controls.customKinds.value[userId] ?? 'FIXED';
  }

  /** Cambiar de tipo vacía el valor: un importe escrito no se vuelve un porcentaje. */
  protected setKind(userId: string, kind: CustomKind): void {
    const { customKinds, customValues } = this.form.controls;
    customKinds.setValue({ ...customKinds.value, [userId]: kind });
    customValues.setValue({ ...customValues.value, [userId]: '' });
  }

  protected valueOf(userId: string): string {
    return this.valuesControl().value[userId] ?? '';
  }

  protected setValue(userId: string, value: string): void {
    const control = this.valuesControl();
    control.setValue({ ...control.value, [userId]: value });
  }

  /** Cada tipo guarda lo suyo: cambiar de tipo no convierte un monto en porcentaje. */
  private valuesControl(): FormControl<Record<string, string>> {
    const { splitType, percentages, exactAmounts, shareCounts, customValues } = this.form.controls;
    switch (splitType.value) {
      case 'CUSTOM':
        return customValues;
      case 'SHARES':
        return shareCounts;
      case 'PERCENTAGE':
        return percentages;
      default:
        return exactAmounts;
    }
  }

  /** "Faltan …", "Sobran …" o "Reparto completo", en montos exactos y porcentajes. */
  protected remainder(group: GroupSummary): string | null {
    const { splitType } = this.form.controls;
    if (splitType.value === 'EQUAL' || splitType.value === 'SHARES') {
      return null;
    }
    if (splitType.value === 'CUSTOM') {
      return this.customRemainder(group);
    }
    const percentage = splitType.value === 'PERCENTAGE';
    const parts = this.form.controls.participants.value.map((userId) => this.valueOf(userId));
    const remainder = percentage
      ? percentRemainder(parts)
      : splitRemainder(this.form.controls.amount.value, parts, group.defaultCurrency);
    return remainder && this.describeRemainder(remainder, percentage, group);
  }

  /** Reparto combinado: primero los importes fijos y, con lo que queda, los porcentajes. */
  private customRemainder(group: GroupSummary): string | null {
    const people = this.form.controls.participants.value;
    const valuesOf = (kind: CustomKind): string[] =>
      people.filter((userId) => this.kindOf(userId) === kind).map((userId) => this.valueOf(userId));
    const percentages = valuesOf('PERCENT');
    const afterFixed = splitRemainder(
      this.form.controls.amount.value,
      valuesOf('FIXED'),
      group.defaultCurrency,
    );
    if (afterFixed === null) {
      return null;
    }
    if (percentages.length === 0 || afterFixed.kind === 'over') {
      return this.describeRemainder(afterFixed, false, group);
    }
    // Sin diferencia, los fijos ya son el total y los porcentajes no tienen nada que repartir.
    if (afterFixed.kind !== 'missing') {
      return TEXTS.expenses.customNothingLeft;
    }
    const remainder = percentRemainder(percentages);
    return remainder && this.describeRemainder(remainder, true, group);
  }

  private describeRemainder(
    remainder: SplitRemainder,
    percentage: boolean,
    group: GroupSummary,
  ): string {
    const texts = TEXTS.expenses;
    switch (remainder.kind) {
      case 'complete':
        return texts.splitComplete;
      case 'incomplete':
        return percentage ? texts.splitIncompletePercentage : texts.splitIncomplete;
      default:
        return texts[remainder.kind](
          percentage
            ? texts.percent(remainder.amount)
            : formatMoney(remainder.amount, group.defaultCurrency),
        );
    }
  }

  /** El rechazo del backend, o "elige al menos una persona" si se desmarcó a todos. */
  protected participantsError(): string | null {
    const control = this.form.controls.participants;
    if (control.touched && control.hasError('required')) {
      return TEXTS.expenses.noParticipants;
    }
    return this.serverError('participants');
  }

  /** PendingTasks: whenStable (app y pruebas) espera a que termine el envío. */
  protected submit(group: GroupSummary, members: ExpensePerson[]): void {
    void this.pendingTasks.run(() => this.save(group, members));
  }

  private async save(group: GroupSummary, members: ExpensePerson[]): Promise<void> {
    if (this.saving() || this.stale()) {
      return;
    }
    const {
      title,
      amount,
      expenseDate,
      expenseTime,
      description,
      categoryId,
      paidBy,
      participants,
      splitType,
    } = this.form.getRawValue();
    if (participants.length === 0) {
      this.form.controls.participants.markAsTouched();
      return;
    }
    if (paidBy === '') {
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    try {
      const request: NewExpenseRequest = {
        title: title.trim(),
        description: description.trim() === '' ? null : description.trim(),
        ...(categoryId ? { categoryId } : {}),
        paidBy,
        amount: toApiAmount(amount),
        currency: group.defaultCurrency,
        expenseDate: `${expenseDate}T00:00:00Z`,
        expenseTime: expenseTime === '' ? null : expenseTime,
        split: {
          type: splitType,
          // En el orden de la lista de miembros, no en el que se marcaron.
          participants: members
            .filter(({ userId }) => participants.includes(userId))
            .map(({ userId }) => {
              switch (splitType) {
                case 'EQUAL':
                  return { userId };
                case 'EXACT_AMOUNT':
                  return { userId, amount: toApiAmount(this.valueOf(userId)) };
                case 'PERCENTAGE':
                  return { userId, percentage: toApiAmount(this.valueOf(userId)) };
                case 'SHARES':
                  return { userId, shares: toApiShares(this.valueOf(userId)) };
                case 'CUSTOM':
                  return this.kindOf(userId) === 'PERCENT'
                    ? { userId, percentage: toApiAmount(this.valueOf(userId)) }
                    : { userId, amount: toApiAmount(this.valueOf(userId)) };
              }
            }),
        },
      };
      if (this.editedExpense) {
        await this.expensesService.updateExpense(
          group.id,
          this.editedExpense.id,
          request,
          this.idempotencyKey,
          this.editedExpense.resourceVersion,
        );
      } else {
        await this.expensesService.createExpense(group.id, request, this.idempotencyKey);
      }
      this.toast.success(TEXTS.expenses.saved);
      if (this.dialogRef) {
        this.dialogRef.close(true);
      } else {
        await this.router.navigate(this.returnRoute);
      }
    } catch (error) {
      if (error instanceof ExpenseValidationError) {
        this.showServerErrors(error.fieldErrors);
        return;
      }
      // Cualquier error que no sea HTTP es un defecto y se relanza.
      if (!(error instanceof HttpErrorResponse)) {
        throw error;
      }
      // Sin red y 5xx ya los avisa el banner global (authErrorInterceptor); el formulario queda
      // como estaba para reintentar.
      const body = error.error as Partial<ApiErrorEnvelope> | null;
      const code = body?.error?.code ?? '';
      if (code === 'STALE_VERSION') {
        this.stale.set(true);
        this.saveError.set(TEXTS.expenses.staleVersion);
      } else {
        this.saveError.set(
          code === 'PERMISSION_DENIED' && this.expenseId
            ? TEXTS.expenses.editPermissionDenied
            : (TEXTS.expenses.saveErrors[code] ?? null),
        );
      }
    } finally {
      this.saving.set(false);
    }
  }

  /** Pone cada mensaje en su campo sin tocar su valor (así no cambia la clave de idempotencia). */
  private showServerErrors(fieldErrors: Record<string, string>): void {
    for (const [field, message] of Object.entries(fieldErrors)) {
      const control = this.form.get(field);
      control?.setErrors({ server: message });
      control?.markAsTouched();
    }
  }
}

/** Coma decimal (como se escribe en español) a punto, que es lo que pide la API. */
function toApiAmount(text: string): string {
  return text.trim().replace(',', '.');
}

/** Convierte solo enteros seguros y positivos; el servidor valida los campos ausentes. */
function toApiShares(text: string): number | undefined {
  const digits = text.trim();
  const shares = Number(digits);
  return /^[0-9]+$/.test(digits) && Number.isSafeInteger(shares) && shares > 0 ? shares : undefined;
}

/** La hora local de ahora, como la pide un `<input type="time">` ("18:45"). */
function nowInLocalTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/** Hoy en la hora local del usuario, como lo pide un `<input type="date">` ("2026-11-18"). */
function todayInLocalTime(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${String(now.getFullYear())}-${month}-${day}`;
}
