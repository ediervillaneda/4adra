import { describe, it, expect, beforeEach, vi } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { CategoriesService } from '../../../core/categories/categories.service';
import { FAKE_CATEGORIES } from '../../../core/categories/categories.fixtures';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ExpenseListComponent } from './expense-list.component';
import { ExpensesService } from '../../../core/expenses/expenses.service';
import { Expense, GroupMember, GroupSummary } from '../../../shared/api';
import { TEXTS } from '../../../shared/texts';

const CASA: GroupSummary = {
  id: 'grp_casa',
  name: 'Casa',
  description: null,
  defaultCurrency: 'COP',
  status: 'ACTIVE',
  role: 'MEMBER',
  createdAt: '2026-11-12T15:00:00.000Z',
  updatedAt: '2026-11-12T15:00:00.000Z',
};

const MEMBERS: GroupMember[] = [
  {
    userId: 'usr_ana',
    displayName: 'Ana',
    photoUrl: null,
    role: 'OWNER',
    status: 'ACTIVE',
    joinedAt: '2026-11-12T15:00:00.000Z',
  },
  {
    userId: 'usr_juan',
    displayName: 'Juan',
    photoUrl: null,
    role: 'MEMBER',
    status: 'ACTIVE',
    joinedAt: '2026-11-12T15:00:00.000Z',
  },
];

function expense(overrides: Partial<Expense>): Expense {
  return {
    id: 'exp_1',
    groupId: 'grp_casa',
    title: 'Mercado',
    description: null,
    categoryId: null,
    paidBy: 'usr_ana',
    originalAmount: '150000',
    currency: 'COP',
    exchangeRate: '1',
    convertedAmount: '150000',
    calculationProfileVersion: 1,
    expenseDate: '2026-11-17T00:00:00.000Z',
    expenseTime: null,
    split: { type: 'EQUAL', participants: [] },
    status: 'ACTIVE',
    resourceVersion: 1,
    createdBy: 'usr_ana',
    createdAt: '2026-11-17T15:00:00.000Z',
    updatedAt: '2026-11-17T15:00:00.000Z',
    ...overrides,
  };
}

async function render(
  expenses: Expense[],
  group: GroupSummary = CASA,
  members: GroupMember[] = MEMBERS,
  listExpenses = () => Promise.resolve(expenses),
  dialog = { open: vi.fn() },
): Promise<ComponentFixture<ExpenseListComponent>> {
  TestBed.configureTestingModule({
    imports: [ExpenseListComponent],
    providers: [
      { provide: CategoriesService, useValue: FAKE_CATEGORIES },
      provideRouter([]),
      { provide: ExpensesService, useValue: { listExpenses } },
    ],
  });
  TestBed.overrideProvider(MatDialog, { useValue: dialog });
  const fixture = TestBed.createComponent(ExpenseListComponent);
  fixture.componentRef.setInput('group', group);
  fixture.componentRef.setInput('members', members);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

/** Texto visible, con los espacios duros de Intl como espacios normales. */
function text(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function root(fixture: ComponentFixture<ExpenseListComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function byTestId<T extends Element = HTMLElement>(
  fixture: ComponentFixture<ExpenseListComponent>,
  testId: string,
): T | null {
  return root(fixture).querySelector<T>(`[data-testid="${testId}"]`);
}

function titles(fixture: ComponentFixture<ExpenseListComponent>): string[] {
  return Array.from(root(fixture).querySelectorAll('[data-testid="expense-title"]')).map((title) =>
    text(title),
  );
}

function click(fixture: ComponentFixture<ExpenseListComponent>, testId: string): void {
  byTestId(fixture, testId)?.click();
  fixture.detectChanges();
}

function fill(
  fixture: ComponentFixture<ExpenseListComponent>,
  testId: string,
  value: string,
): void {
  const control = byTestId<HTMLInputElement | HTMLSelectElement>(fixture, testId);
  if (!control) {
    throw new Error(`No existe ${testId}`);
  }
  control.value = value;
  control.dispatchEvent(new Event(control instanceof HTMLSelectElement ? 'change' : 'input'));
  fixture.detectChanges();
}

const OCTOBER_AND_NOVEMBER = (): Expense[] => [
  expense({ id: 'e4', title: 'Luz', expenseDate: '2026-11-17T00:00:00.000Z', paidBy: 'usr_juan' }),
  expense({
    id: 'e3',
    title: 'Galletas Cascabel',
    expenseDate: '2026-10-25T00:00:00.000Z',
    expenseTime: '16:30',
    description: 'Para la reunión',
  }),
  expense({ id: 'e2', title: 'Taxi', expenseDate: '2026-10-25T00:00:00.000Z', paidBy: 'usr_juan' }),
  expense({ id: 'e1', title: 'Arriendo', expenseDate: '2026-10-01T00:00:00.000Z' }),
];

describe('ExpenseListComponent', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('shouldShowTitleAmountInTheGroupCurrencyDateAndPayerInTheBackendOrder', async () => {
    const fixture = await render([
      expense({ id: 'exp_2', title: 'Luz', originalAmount: '85500', paidBy: 'usr_juan' }),
      expense({ id: 'exp_1', title: 'Mercado', expenseDate: '2026-11-03T00:00:00.000Z' }),
      expense({ id: 'exp_0', title: 'Taxi', paidBy: 'usr_ex_miembro' }),
    ]);

    const rows = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="expense-item"]'),
    ).map((row) => [
      text(row.querySelector('[data-testid="expense-title"]')),
      text(row.querySelector('[data-testid="expense-amount"]')),
      text(row.querySelector('[data-testid="expense-date"]')),
      text(row.querySelector('[data-testid="expense-payer"]')),
    ]);

    expect(rows).toEqual([
      ['Luz', '$ 85.500', '17 nov 2026', 'Pagó Juan'],
      ['Mercado', '$ 150.000', '3 nov 2026', 'Pagó Ana'],
      ['Taxi', '$ 150.000', '17 nov 2026', 'Pagó un exmiembro'],
    ]);
  });

  it('shouldShowCentsForOtherCurrencies', async () => {
    const fixture = await render([expense({ originalAmount: '33.34', currency: 'USD' })], {
      ...CASA,
      defaultCurrency: 'USD',
    });

    expect(
      text((fixture.nativeElement as HTMLElement).querySelector('[data-testid="expense-amount"]')),
    ).toBe('US$ 33,34');
  });

  it('shouldOfferNewExpenseOnlyToRolesThatWriteInAnActiveGroup', async () => {
    const offered: Record<string, boolean> = {};
    const cases: [string, GroupSummary][] = [
      ['OWNER', { ...CASA, role: 'OWNER' }],
      ['ADMINISTRATOR', { ...CASA, role: 'ADMINISTRATOR' }],
      ['MEMBER', { ...CASA, role: 'MEMBER' }],
      ['READ_ONLY', { ...CASA, role: 'READ_ONLY' }],
      ['ARCHIVED_OWNER', { ...CASA, role: 'OWNER', status: 'ARCHIVED' }],
    ];
    for (const [name, group] of cases) {
      TestBed.resetTestingModule();
      const fixture = await render([], group);
      offered[name] =
        (fixture.nativeElement as HTMLElement).querySelector('[data-testid="new-expense"]') !==
        null;
    }

    expect(offered).toEqual({
      OWNER: true,
      ADMINISTRATOR: true,
      MEMBER: true,
      READ_ONLY: false,
      ARCHIVED_OWNER: false,
    });
  });

  it('shouldReloadAndNotifyOnlyWhenThePopupSavedAnExpense', async () => {
    for (const [saved, loads] of [
      [true, 2],
      [undefined, 1],
    ] as const) {
      TestBed.resetTestingModule();
      const listExpenses = vi.fn(() => Promise.resolve([]));
      const open = vi.fn(() => ({ afterClosed: () => of(saved) }));
      const fixture = await render([], CASA, MEMBERS, listExpenses, { open });
      const changed = vi.fn();
      fixture.componentInstance.changed.subscribe(changed);

      click(fixture, 'new-expense');
      await fixture.whenStable();

      expect(open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ data: { groupId: 'grp_casa' } }),
      );
      expect(listExpenses).toHaveBeenCalledTimes(loads);
      expect(changed).toHaveBeenCalledTimes(saved ? 1 : 0);
    }
  });

  it('shouldNotOfferDeletedExpensesFromTheListBecauseItIsATabNow', async () => {
    const fixture = await render([], { ...CASA, role: 'OWNER' });

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="deleted-expenses"]'),
    ).toBeNull();
  });

  it('shouldLinkEachExpenseToItsDetail', async () => {
    const fixture = await render([expense({})]);

    const item = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="expense-item"]',
    );
    expect(item?.getAttribute('href')).toBe('/grupos/grp_casa/gastos/exp_1');
  });

  it('shouldGroupTheExpensesByMonthWithTheirCountInTheReceivedOrder', async () => {
    const fixture = await render(OCTOBER_AND_NOVEMBER());

    const months = Array.from(root(fixture).querySelectorAll('[data-testid="month-header"]')).map(
      (header) => [
        text(header.querySelector('[data-testid="month-title"]')),
        text(header.querySelector('[data-testid="month-count"]')),
      ],
    );

    expect(months).toEqual([
      ['Noviembre 2026', '1 gasto'],
      ['Octubre 2026', '3 gastos'],
    ]);
    expect(titles(fixture)).toEqual(['Luz', 'Galletas Cascabel', 'Taxi', 'Arriendo']);
  });

  it('shouldShowTheTimeNextToTheDateOnlyWhenTheExpenseHasOne', async () => {
    const fixture = await render(OCTOBER_AND_NOVEMBER());

    const dates = Array.from(root(fixture).querySelectorAll('[data-testid="expense-date"]')).map(
      (date) => text(date),
    );

    expect(dates).toEqual(['17 nov 2026', '25 oct 2026, 16:30', '25 oct 2026', '1 oct 2026']);
  });

  it('shouldOpenAndCloseTheFiltersKeepingThemAppliedWhenClosed', async () => {
    const fixture = await render(OCTOBER_AND_NOVEMBER());
    expect(byTestId(fixture, 'filters-panel')).toBeNull();

    click(fixture, 'toggle-filters');
    expect(byTestId(fixture, 'filters-panel')).not.toBeNull();
    fill(fixture, 'filter-search', 'taxi');
    click(fixture, 'close-filters');

    expect(byTestId(fixture, 'filters-panel')).toBeNull();
    expect(titles(fixture)).toEqual(['Taxi']);
  });

  it('shouldFilterBySearchDatesAndMemberAndUpdateTheMonthCounts', async () => {
    const fixture = await render(OCTOBER_AND_NOVEMBER());
    click(fixture, 'toggle-filters');

    fill(fixture, 'filter-search', 'REUNION');
    expect(titles(fixture)).toEqual(['Galletas Cascabel']);

    fill(fixture, 'filter-search', '');
    fill(fixture, 'filter-from', '2026-10-25');
    fill(fixture, 'filter-to', '2026-11-30');
    expect(titles(fixture)).toEqual(['Luz', 'Galletas Cascabel', 'Taxi']);

    fill(fixture, 'filter-member', 'usr_juan');
    expect(titles(fixture)).toEqual(['Luz', 'Taxi']);
    expect(
      Array.from(root(fixture).querySelectorAll('[data-testid="month-count"]')).map((count) =>
        text(count),
      ),
    ).toEqual(['1 gasto', '1 gasto']);
  });

  it('shouldExplainWhenNothingMatchesAndRestoreTheListWhenClearingTheFilters', async () => {
    const fixture = await render(OCTOBER_AND_NOVEMBER());
    click(fixture, 'toggle-filters');

    fill(fixture, 'filter-search', 'zzz');

    expect(titles(fixture)).toEqual([]);
    expect(text(byTestId(fixture, 'no-results'))).toContain(TEXTS.expenses.noResults);
    click(fixture, 'clear-filters');
    expect(titles(fixture)).toHaveLength(4);
    expect(byTestId<HTMLInputElement>(fixture, 'filter-search')?.value).toBe('');
  });

  it('shouldNotOfferFiltersOrTheNoResultsNoticeWhenThereAreNoExpenses', async () => {
    const fixture = await render([]);

    expect(byTestId(fixture, 'toggle-filters')).toBeNull();
    expect(byTestId(fixture, 'expenses-empty')).not.toBeNull();
  });

  it('shouldShowThePayerAvatarAndTheParticipantsAvatars', async () => {
    const members: GroupMember[] = [
      { ...(MEMBERS[0] as GroupMember), photoUrl: 'https://example.com/ana.jpg' },
      ...MEMBERS.slice(1),
    ];
    const fixture = await render(
      [
        expense({
          id: 'e1',
          paidBy: 'usr_ana',
          split: {
            type: 'EQUAL',
            participants: [
              { userId: 'usr_ana', amount: '75000' },
              { userId: 'usr_juan', amount: '75000' },
            ],
          },
        }),
        expense({ id: 'e2', paidBy: 'usr_juan' }),
      ],
      CASA,
      members,
    );

    const [first, second] = Array.from(
      root(fixture).querySelectorAll('[data-testid="expense-item"]'),
    );

    expect(first?.querySelector('[data-testid="payer-avatar"] img')?.getAttribute('src')).toBe(
      'https://example.com/ana.jpg',
    );
    expect(text(second?.querySelector('[data-testid="payer-avatar"]'))).toBe('J');
    expect(first?.querySelectorAll('[data-testid="participant-avatar"]')).toHaveLength(2);
  });

  it('shouldOpenTheEditableFormOrTheReadOnlyDetailDependingOnTheRole', async () => {
    for (const [role, component] of [
      ['MEMBER', 'CreateExpenseComponent'],
      ['READ_ONLY', 'ExpenseDetailComponent'],
    ] as const) {
      TestBed.resetTestingModule();
      const open = vi.fn(() => ({ afterClosed: () => of(undefined) }));
      const fixture = await render(
        [expense({ id: 'exp_1' })],
        { ...CASA, role },
        MEMBERS,
        () => Promise.resolve([expense({ id: 'exp_1' })]),
        { open },
      );

      click(fixture, 'expense-item');

      const [opened, config] = open.mock.calls[0] as unknown as [{ name: string }, unknown];
      expect(opened.name).toContain(component);
      expect(config).toEqual(
        expect.objectContaining({ data: { groupId: 'grp_casa', expenseId: 'exp_1' } }),
      );
    }
  });
});

describe('categoría en la lista', () => {
  it('shouldShowTheCategoryOnlyOnExpensesThatHaveOne', async () => {
    const fixture = await render([expense({ categoryId: 'taxi' }), expense({ id: 'exp_2' })]);

    const shown = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '[data-testid="expense-category"]',
    );

    expect([...shown].map(text)).toEqual(['🚕']);
    expect(shown[0]!.getAttribute('aria-label')).toBe('Taxis y Uber');
  });
});

describe('error al cargar los gastos', () => {
  it('shouldExplainItAndLoadAgainOnRetry', async () => {
    const listExpenses = vi
      .fn<() => Promise<Expense[]>>()
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }))
      .mockResolvedValue([expense({})]);
    const fixture = await render([], CASA, MEMBERS, listExpenses);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="alert"]')).not.toBeNull();

    element.querySelector<HTMLButtonElement>('[data-testid="retry"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(element.querySelectorAll('[data-testid="expense-item"]')).toHaveLength(1);
  });
});
