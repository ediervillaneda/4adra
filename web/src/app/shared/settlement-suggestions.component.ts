import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { GroupSettlementSuggestions } from './api';
import { formatMoney } from './money-format';
import { TEXTS } from './texts';

/** Panel "Para quedar al día": las transferencias que sugiere el backend. */
@Component({
  selector: 'app-settlement-suggestions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="suggestions" aria-labelledby="settlement-suggestions-title">
      <h3 id="settlement-suggestions-title">{{ texts.balances.suggestionsTitle }}</h3>
      @if (failed()) {
        <p class="empty" data-testid="suggestions-error" role="alert">
          {{ texts.errors.generic }}
        </p>
      } @else if (lines(); as lines) {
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
  `,
  styles: `
    .suggestions {
      display: block;
      overflow-wrap: anywhere;
    }
    ul {
      list-style: none;
      padding: 0;
    }
    li {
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
    .empty {
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class SettlementSuggestionsComponent {
  /** `null` mientras no hay sugerencias o nombres que mostrar. */
  readonly suggestions = input<GroupSettlementSuggestions | null>(null);
  readonly names = input<ReadonlyMap<string, string>>(new Map());
  readonly failed = input(false);
  protected readonly texts = TEXTS;
  protected readonly lines = computed(() => {
    const view = this.suggestions();
    if (!view) {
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
}
