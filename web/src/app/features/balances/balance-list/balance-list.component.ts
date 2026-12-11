import {
  ChangeDetectionStrategy,
  Component,
  computed,
  OnInit,
  PendingTasks,
  inject,
  input,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { BalancesService } from '../../../core/balances/balances.service';
import { GroupNotFoundError, GroupsService } from '../../../core/groups/groups.service';
import {
  BalanceMember,
  GroupBalances,
  GroupMember,
  GroupSettlementSuggestions,
  GroupSummary,
  Settlement,
} from '../../../shared/api';
import { SettlementsService } from '../../../core/settlements/settlements.service';
import { formatMoney } from '../../../shared/money-format';
import { settlementPeople } from '../../../shared/settlement-people';
import { TEXTS } from '../../../shared/texts';

type BalanceStatus = 'owed' | 'owes' | 'settled';

interface BalanceRow {
  userId: string;
  name: string;
  paid: string;
  consumed: string;
  payments: string | null;
  status: BalanceStatus;
  statusText: string;
  /** Ancho de la barra en % de la pista; la mayor deuda o saldo llega al borde (50 %). */
  barWidth: number;
}

/** Pestaña "Balances" del detalle del grupo (historia #3 de la pieza 3). */
@Component({
  selector: 'app-balance-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (failed()) {
      <p class="empty" data-testid="balances-error" role="alert">{{ texts.errors.generic }}</p>
    } @else if (rows(); as rows) {
      @if (rows.length === 0) {
        <p class="empty" data-testid="balances-empty">{{ texts.balances.empty }}</p>
      } @else {
        <ul class="balances">
          @for (row of rows; track row.userId) {
            <li data-testid="balance-item">
              <div class="heading">
                <span class="name" data-testid="balance-name">{{ row.name }}</span>
                <span data-testid="balance-status" class="status" [class]="row.status">{{
                  row.statusText
                }}</span>
              </div>
              <!-- Eje en cero: a la izquierda quien debe, a la derecha a quien le deben. -->
              <div class="axis" aria-hidden="true">
                @if (row.status !== 'settled') {
                  <span class="bar" [class]="row.status" [style.width.%]="row.barWidth"></span>
                }
              </div>
              <div class="detail">
                <span data-testid="balance-paid">{{ row.paid }}</span>
                <span data-testid="balance-consumed">{{ row.consumed }}</span>
                @if (row.payments) {
                  <span data-testid="balance-payments">{{ row.payments }}</span>
                }
              </div>
            </li>
          }
        </ul>
      }
    }
    @if (!failed()) {
      <section class="suggestions" aria-labelledby="settlement-suggestions-title">
        <h3 id="settlement-suggestions-title">{{ texts.balances.suggestionsTitle }}</h3>
        @if (suggestionsFailed()) {
          <p class="empty" data-testid="suggestions-error" role="alert">
            {{ texts.errors.generic }}
          </p>
        } @else if (suggestionLines(); as lines) {
          @if (lines.length) {
            <ul>
              @for (line of lines; track $index) {
                <li data-testid="suggestion-item">
                  <span>{{ line.phrase }}</span>&ngsp;<span class="amount">{{ line.amount }}</span>
                </li>
              }
            </ul>
          } @else {
            <p class="empty" data-testid="suggestions-empty">
              {{ texts.balances.suggestionsEmpty }}
            </p>
          }
        } @else {
          <p class="empty" role="status">{{ texts.balances.suggestionsLoading }}</p>
        }
      </section>
    }
  `,
  styles: `
    .balances {
      list-style: none;
      margin: 16px 0 0;
      padding: 0;
    }
    .balances li {
      padding-block: 10px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    .heading {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 4px 12px;
    }
    .name {
      font: var(--mat-sys-title-medium);
      overflow-wrap: anywhere;
    }
    .axis {
      position: relative;
      height: 12px;
      margin-block: 6px;
    }
    .axis::after {
      content: '';
      position: absolute;
      left: calc(50% - 1px);
      inset-block: -3px;
      width: 2px;
      background: var(--mat-sys-on-surface);
    }
    .bar {
      position: absolute;
      inset-block: 0;
    }
    .bar.owed {
      left: 50%;
      border-radius: 0 4px 4px 0;
      background: var(--balance-positive);
    }
    .bar.owes {
      right: 50%;
      border-radius: 4px 0 0 4px;
      background: var(--balance-negative);
    }
    .detail {
      display: flex;
      flex-direction: column;
      color: var(--mat-sys-on-surface-variant);
      overflow-wrap: anywhere;
    }
    .suggestions {
      margin-top: 24px;
      overflow-wrap: anywhere;
    }
    .suggestions ul {
      list-style: none;
      padding: 0;
    }
    .suggestions li {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 4px 12px;
      padding-block: 12px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    .amount {
      font: var(--mat-sys-title-medium);
    }
    .empty,
    .settled {
      color: var(--mat-sys-on-surface-variant);
    }
    .status {
      font: var(--mat-sys-title-small);
    }
    .status.owed {
      color: var(--balance-positive);
    }
    .status.owes {
      color: var(--balance-negative);
    }
  `,
})
export class BalanceListComponent implements OnInit {
  readonly group = input.required<GroupSummary>();
  private readonly balancesService = inject(BalancesService);
  private readonly settlementsService = inject(SettlementsService);
  private readonly groupsService = inject(GroupsService);
  private readonly pendingTasks = inject(PendingTasks);
  protected readonly texts = TEXTS;
  private readonly balanceView = signal<{
    balances: GroupBalances;
    members: GroupMember[];
    payments: Settlement[];
  } | null>(null);
  private readonly suggestionView = signal<GroupSettlementSuggestions | null>(null);
  protected readonly failed = signal(false);
  protected readonly suggestionsFailed = signal(false);

  private readonly names = computed(() => {
    const view = this.balanceView();
    return new Map(
      (view ? settlementPeople(view.members, view.balances.members, view.payments) : []).map(
        ({ userId, displayName }) => [userId, displayName],
      ),
    );
  });

  protected readonly rows = computed(() => {
    const view = this.balanceView();
    return view ? toRows(view.balances, view.members, this.names()) : null;
  });

  protected readonly suggestionLines = computed(() => {
    const view = this.suggestionView();
    if (!view || !this.balanceView()) {
      return null;
    }
    const names = this.names();
    return view.suggestions.map(({ fromUser, toUser, amount }) => ({
      phrase: TEXTS.balances.suggestion(
        names.get(fromUser) ?? TEXTS.expenses.formerMember,
        names.get(toUser) ?? TEXTS.expenses.formerMember,
      ),
      amount: formatMoney(amount, view.currency),
    }));
  });

  ngOnInit(): void {
    const groupId = this.group().id;
    void this.pendingTasks.run(async () => {
      try {
        const [members, balances, payments] = await Promise.all([
          this.groupsService.listMembers(groupId),
          this.balancesService.getBalances(groupId),
          this.settlementsService.list(groupId),
        ]);
        this.balanceView.set({ balances, members, payments });
      } catch (error) {
        if (!(error instanceof HttpErrorResponse || error instanceof GroupNotFoundError)) {
          throw error;
        }
        this.failed.set(true);
      }
    });
    void this.pendingTasks.run(async () => {
      try {
        this.suggestionView.set(await this.balancesService.getSettlementSuggestions(groupId));
      } catch (error) {
        if (!(error instanceof HttpErrorResponse)) {
          throw error;
        }
        this.suggestionsFailed.set(true);
      }
    });
  }
}

/**
 * En el orden de la lista de miembros; los exmiembros, al final si tienen saldo o pagos. Vacío si no
 * hay gastos ni pagos que mostrar.
 */
function toRows(
  { currency, members: balances }: GroupBalances,
  members: GroupMember[],
  names: ReadonlyMap<string, string>,
): BalanceRow[] {
  if (
    balances.every(
      (member) => isZero(member.paid) && isZero(member.consumed) && !hasPayments(member),
    )
  ) {
    return [];
  }
  const order = members.map(({ userId }) => userId);
  const positionOf = ({ userId }: BalanceMember): number => {
    const index = order.indexOf(userId);
    return index === -1 ? order.length : index;
  };
  // Única conversión a número: solo da el ancho de las barras, nunca un monto que se muestre.
  const largest = Math.max(0, ...balances.map(magnitude));
  return balances
    .filter(
      (member) => order.includes(member.userId) || !isZero(member.balance) || hasPayments(member),
    )
    .sort(
      (left, right) =>
        positionOf(left) - positionOf(right) ||
        (left.userId < right.userId ? -1 : Number(left.userId > right.userId)),
    )
    .map((entry) => ({
      ...toRow(entry, currency, names),
      barWidth: largest === 0 ? 0 : (magnitude(entry) / largest) * 50,
    }));
}

function magnitude({ balance }: BalanceMember): number {
  return Math.abs(Number(balance));
}

function toRow(
  { userId, paid, consumed, sent, received, balance }: BalanceMember,
  currency: string,
  names: ReadonlyMap<string, string>,
): Omit<BalanceRow, 'barWidth'> {
  const texts = TEXTS.balances;
  const name = names.get(userId) ?? TEXTS.expenses.formerMember;
  const paidText = texts.paid(formatMoney(paid, currency));
  const consumedText = texts.consumed(formatMoney(consumed, currency));
  // El signo del texto decimal decide la frase; el monto se muestra sin él, sin hacer cuentas.
  const status: BalanceStatus = isZero(balance)
    ? 'settled'
    : balance.startsWith('-')
      ? 'owes'
      : 'owed';
  const amount = formatMoney(balance.replace('-', ''), currency);
  const statusText = status === 'settled' ? texts.settled : texts[status](amount);
  const payments = hasPayments({ sent, received })
    ? texts.payments(formatMoney(sent, currency), formatMoney(received, currency))
    : null;
  return { userId, name, paid: paidText, consumed: consumedText, payments, status, statusText };
}

function hasPayments({ sent, received }: Pick<BalanceMember, 'sent' | 'received'>): boolean {
  return !isZero(sent) || !isZero(received);
}

function isZero(amount: string): boolean {
  return /^-?0(\.0+)?$/.test(amount);
}
