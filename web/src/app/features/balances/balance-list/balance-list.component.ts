import {
  ChangeDetectionStrategy,
  Component,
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
import { BalanceMember, GroupBalances, GroupMember, GroupSummary } from '../../../shared/api';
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
  `,
  styles: `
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
  /** `null` mientras carga; vacío si no hay gastos que repartir. */
  protected readonly rows = signal<BalanceRow[] | null>(null);
  protected readonly failed = signal(false);

  ngOnInit(): void {
    // PendingTasks: whenStable (app y pruebas) espera a que llegue el balance.
    void this.pendingTasks.run(() => this.load());
  }

  /** Miembros y balance se piden juntos: quien entró después de abrir el grupo sale con su nombre. */
  private async load(): Promise<void> {
    const groupId = this.group().id;
    try {
      const [members, balances] = await Promise.all([
        this.groupsService.listMembers(groupId),
        this.balancesService.getBalances(groupId),
      ]);
      this.rows.set(toRows(balances, members));
    } catch (error) {
      // Cualquier otro error que no sea HTTP o de grupo inaccesible es un defecto y se relanza.
      if (!(error instanceof HttpErrorResponse || error instanceof GroupNotFoundError)) {
        throw error;
      }
      this.failed.set(true);
    }
  }
}

/**
 * En el orden de la lista de miembros; los exmiembros, al final y solo si tienen saldo. Vacío si no
 * hay gastos que repartir.
 */
function toRows(
  { currency, members: balances }: GroupBalances,
  members: GroupMember[],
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
    .sort((left, right) => positionOf(left) - positionOf(right))
    .map((entry) => toRow(entry, currency, members));
}

function toRow(
  { userId, paid, consumed, balance }: BalanceMember,
  currency: string,
  members: GroupMember[],
): BalanceRow {
  const texts = TEXTS.balances;
  const name =
    members.find((member) => member.userId === userId)?.displayName ?? TEXTS.expenses.formerMember;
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
