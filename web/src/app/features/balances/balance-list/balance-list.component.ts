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
import { MatListModule } from '@angular/material/list';
import { BalancesService } from '../../../core/balances/balances.service';
import { GroupNotFoundError, GroupsService } from '../../../core/groups/groups.service';
import {
  BalanceMember,
  GroupBalances,
  GroupMember,
  GroupSettlementSuggestions,
  GroupSummary,
} from '../../../shared/api';
import { formatMoney } from '../../../shared/money-format';
import { TEXTS } from '../../../shared/texts';

type BalanceStatus = 'owed' | 'owes' | 'settled';

interface BalanceRow {
  userId: string;
  name: string;
  paid: string;
  consumed: string;
  status: BalanceStatus;
  statusText: string;
}

/** Pestaña "Balances" del detalle del grupo (historia #3 de la pieza 3). */
@Component({
  selector: 'app-balance-list',
  imports: [MatListModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (failed()) {
      <p class="empty" data-testid="balances-error" role="alert">{{ texts.errors.generic }}</p>
    } @else if (rows(); as rows) {
      @if (rows.length === 0) {
        <p class="empty" data-testid="balances-empty">{{ texts.balances.empty }}</p>
      } @else {
        <mat-list>
          @for (row of rows; track row.userId) {
            <mat-list-item data-testid="balance-item">
              <span matListItemTitle data-testid="balance-name">{{ row.name }}</span>
              <span matListItemLine data-testid="balance-paid">{{ row.paid }}</span>
              <span matListItemLine data-testid="balance-consumed">{{ row.consumed }}</span>
              <span matListItemMeta>
                <span data-testid="balance-status" class="status" [class]="row.status">{{
                  row.statusText
                }}</span>
              </span>
            </mat-list-item>
          }
        </mat-list>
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
                <li data-testid="suggestion-item">{{ line }}</li>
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
    .suggestions {
      padding-inline: 1rem;
      overflow-wrap: anywhere;
    }
    .suggestions ul {
      padding-inline-start: 1.25rem;
    }
    .empty,
    .settled {
      color: var(--mat-sys-on-surface-variant);
    }
    .status {
      font: var(--mat-sys-title-small);
    }
    .owed {
      color: light-dark(#1b6e3c, #7edb9c);
    }
    .owes {
      color: var(--mat-sys-error);
    }
  `,
})
export class BalanceListComponent implements OnInit {
  readonly group = input.required<GroupSummary>();
  private readonly balancesService = inject(BalancesService);
  private readonly groupsService = inject(GroupsService);
  private readonly pendingTasks = inject(PendingTasks);
  protected readonly texts = TEXTS;
  private readonly balanceView = signal<{ balances: GroupBalances; members: GroupMember[] } | null>(
    null,
  );
  private readonly suggestionView = signal<GroupSettlementSuggestions | null>(null);
  protected readonly failed = signal(false);
  protected readonly suggestionsFailed = signal(false);

  private readonly names = computed(() => {
    const view = this.balanceView();
    const names = new Map(view?.members.map(({ userId, displayName }) => [userId, displayName]));
    const former = new Set(
      view?.balances.members.filter(({ balance }) => !isZero(balance)).map(({ userId }) => userId),
    );
    for (const { fromUser, toUser } of this.suggestionView()?.suggestions ?? []) {
      former.add(fromUser);
      former.add(toUser);
    }
    const formerIds = [...former].filter((id) => !names.has(id)).sort();
    formerIds.forEach((id, index) => {
      names.set(
        id,
        formerIds.length === 1
          ? TEXTS.expenses.formerMember
          : TEXTS.expenses.numberedFormerMember(index + 1),
      );
    });
    return names;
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
    return view.suggestions.map(({ fromUser, toUser, amount }) =>
      TEXTS.balances.suggestion(
        names.get(fromUser) ?? TEXTS.expenses.formerMember,
        names.get(toUser) ?? TEXTS.expenses.formerMember,
        formatMoney(amount, view.currency),
      ),
    );
  });

  ngOnInit(): void {
    const groupId = this.group().id;
    void this.pendingTasks.run(async () => {
      try {
        const [members, balances] = await Promise.all([
          this.groupsService.listMembers(groupId),
          this.balancesService.getBalances(groupId),
        ]);
        this.balanceView.set({ balances, members });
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
 * En el orden de la lista de miembros; los exmiembros, al final y solo si tienen saldo. Vacío si no
 * hay gastos que repartir.
 */
function toRows(
  { currency, members: balances }: GroupBalances,
  members: GroupMember[],
  names: ReadonlyMap<string, string>,
): BalanceRow[] {
  if (balances.every(({ paid, consumed }) => isZero(paid) && isZero(consumed))) {
    return [];
  }
  const order = members.map(({ userId }) => userId);
  const positionOf = ({ userId }: BalanceMember): number => {
    const index = order.indexOf(userId);
    return index === -1 ? order.length : index;
  };
  return balances
    .filter(({ userId, balance }) => order.includes(userId) || !isZero(balance))
    .sort(
      (left, right) =>
        positionOf(left) - positionOf(right) ||
        (left.userId < right.userId ? -1 : Number(left.userId > right.userId)),
    )
    .map((entry) => toRow(entry, currency, names));
}

function toRow(
  { userId, paid, consumed, balance }: BalanceMember,
  currency: string,
  names: ReadonlyMap<string, string>,
): BalanceRow {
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
  return { userId, name, paid: paidText, consumed: consumedText, status, statusText };
}

function isZero(amount: string): boolean {
  return /^-?0(\.0+)?$/.test(amount);
}
