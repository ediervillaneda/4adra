import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BalanceListComponent } from './balance-list.component';
import { TEXTS } from '../../../shared/texts';
import { BalanceMember, GroupMember, GroupSummary, Settlement } from '../../../shared/api';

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

function member(userId: string, displayName: string): GroupMember {
  return {
    userId,
    displayName,
    photoUrl: null,
    role: 'MEMBER',
    status: 'ACTIVE',
    joinedAt: '2026-11-12T15:00:00.000Z',
  };
}

const MEMBERS = [member('usr_ana', 'Ana'), member('usr_eva', 'Eva'), member('usr_juan', 'Juan')];

function balance(userId: string, paid: string, consumed: string, net: string): BalanceMember {
  return { userId, paid, consumed, sent: '0', received: '0', balance: net };
}

/** Texto con los espacios duros de Intl.NumberFormat convertidos en normales. */
function text(element: Element | null): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

async function render(
  balances: BalanceMember[],
  members = MEMBERS,
  suggestions: { fromUser: string; toUser: string; amount: string }[] | 'error' = [],
  payments: Pick<Settlement, 'fromUser' | 'toUser' | 'status'>[] = [],
): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [BalanceListComponent],
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(BalanceListComponent);
  fixture.componentRef.setInput('group', CASA);
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  expect(
    text(fixture.nativeElement.querySelector('app-settlement-suggestions [role="status"]')),
  ).toBe(TEXTS.balances.suggestionsLoading);
  // Los miembros se piden junto con el balance, para no usar una lista vieja.
  http
    .expectOne('/api/v1/groups/grp_casa/members')
    .flush({ data: members, meta: { requestId: 'req_1' } });
  http.expectOne('/api/v1/groups/grp_casa/balances').flush({
    data: {
      groupId: 'grp_casa',
      currency: 'COP',
      calculatedAt: '2026-11-12T15:00:00.000Z',
      isDirty: false,
      totalExpenses: '0',
      members: balances,
    },
    meta: { requestId: 'req_1' },
  });
  http
    .expectOne('/api/v1/groups/grp_casa/settlements')
    .flush({ data: payments, meta: { requestId: 'req_1' } });
  const request = http.expectOne('/api/v1/groups/grp_casa/settlement-suggestions');
  if (suggestions === 'error') {
    request.flush(null, { status: 500, statusText: 'Server Error' });
  } else {
    request.flush({ data: { currency: 'COP', suggestions }, meta: { requestId: 'req_1' } });
  }
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

function rows(element: HTMLElement): string[][] {
  return Array.from(element.querySelectorAll('[data-testid="balance-item"]')).map((row) => {
    const status = row.querySelector('[data-testid="balance-status"]')!;
    return [
      text(row.querySelector('[data-testid="balance-name"]')),
      // En líneas separadas: en un celular una sola línea se corta.
      text(row.querySelector('[data-testid="balance-paid"]')),
      text(row.querySelector('[data-testid="balance-consumed"]')),
      text(status),
      status.className,
    ];
  });
}

describe('BalanceListComponent', () => {
  it('shouldShowPaymentsOnlyForNonzeroTransfersEvenWithoutExpenses', async () => {
    const element = await render([
      { ...balance('usr_ana', '0', '0', '-50'), received: '50' },
      { ...balance('usr_zoe', '0', '0', '50'), sent: '50' },
      balance('usr_eva', '0', '0', '0'),
    ]);
    expect(element.querySelector('[data-testid="balances-empty"]')).toBeNull();
    expect(Array.from(element.querySelectorAll('[data-testid="balance-payments"]'), text)).toEqual([
      'Pagos: envió $ 0 · recibió $ 50',
      'Pagos: envió $ 50 · recibió $ 0',
    ]);
  });

  it('shouldShowSuggestedTransfersAndReuseFormerMemberNumbersFromTheBalanceList', async () => {
    const element = await render(
      [
        balance('usr_ana', '50000', '0', '50000'),
        balance('usr_ex_b', '0', '30000', '-30000'),
        balance('usr_ex_a', '0', '20000', '-20000'),
      ],
      MEMBERS,
      [
        { fromUser: 'usr_ex_b', toUser: 'usr_ana', amount: '30000' },
        { fromUser: 'usr_ex_a', toUser: 'usr_ana', amount: '20000' },
      ],
    );

    expect(text(element.querySelector('h3'))).toBe('Para quedar al día');
    expect(rows(element).map(([name]) => name)).toEqual([
      'Ana',
      'un exmiembro 1',
      'un exmiembro 2',
    ]);
    expect(Array.from(element.querySelectorAll('[data-testid="suggestion-item"]'), text)).toEqual([
      'un exmiembro 2 le paga a Ana $ 30.000',
      'un exmiembro 1 le paga a Ana $ 20.000',
    ]);
  });

  it('shouldShowAnErrorForSuggestionsWhileKeepingTheBalancesVisible', async () => {
    const element = await render([balance('usr_ana', '30', '30', '0')], MEMBERS, 'error');
    expect(rows(element)).toHaveLength(1);
    expect(text(element.querySelector('[data-testid="suggestions-error"]'))).toBe(
      TEXTS.errors.generic,
    );
  });

  it('shouldShowPaidConsumedAndWhetherEachMemberIsOwedOwesOrIsSettled', async () => {
    const element = await render([
      balance('usr_juan', '0', '30000', '-30000'),
      balance('usr_ana', '90000', '60000', '30000'),
      balance('usr_eva', '5000', '5000', '0'),
    ]);

    // En el orden de la lista de miembros.
    expect(rows(element)).toEqual([
      ['Ana', 'Pagó $ 90.000', 'Consumió $ 60.000', 'Le deben $ 30.000', 'status owed'],
      ['Eva', 'Pagó $ 5.000', 'Consumió $ 5.000', 'Al día', 'status settled'],
      ['Juan', 'Pagó $ 0', 'Consumió $ 30.000', 'Debe $ 30.000', 'status owes'],
    ]);
  });

  it('shouldDrawEachBalanceFromTheZeroAxisRelativeToTheLargestOne', async () => {
    const element = await render([
      balance('usr_ana', '90000', '30000', '60000'),
      balance('usr_eva', '5000', '5000', '0'),
      balance('usr_juan', '0', '30000', '-30000'),
    ]);

    const bars = Array.from(element.querySelectorAll('[data-testid="balance-item"]'), (row) => {
      const bar = row.querySelector<HTMLElement>('.bar');
      return bar && [bar.className, bar.style.width];
    });
    expect(bars).toEqual([['bar owed', '50%'], null, ['bar owes', '25%']]);
  });

  it('shouldSayThereAreNoExpensesToSplit', async () => {
    const element = await render([
      balance('usr_ana', '0', '0', '0'),
      balance('usr_juan', '0.00', '0.00', '0.00'),
    ]);

    expect(text(element.querySelector('[data-testid="balances-empty"]'))).toBe(
      'Todavía no hay gastos que repartir',
    );
    expect(rows(element)).toEqual([]);
    expect(text(element.querySelector('[data-testid="suggestions-empty"]'))).toBe(
      'No hay nada que saldar',
    );
  });

  it('shouldShowAFormerMemberAsUnExmiembro', async () => {
    const element = await render([
      balance('usr_ana', '100', '50', '50'),
      balance('usr_zoe', '0', '50', '-50'),
    ]);

    expect(rows(element).map(([name, , , status]) => [name, status])).toEqual([
      ['Ana', 'Le deben $ 50'],
      ['un exmiembro', 'Debe $ 50'],
    ]);
  });

  it('shouldNotListASettledFormerMemberButStillCountTheirExpenses', async () => {
    const element = await render([
      balance('usr_ana', '0', '0', '0'),
      balance('usr_zoe', '30', '30', '0'),
    ]);

    expect(element.querySelector('[data-testid="balances-empty"]')).toBeNull();
    expect(rows(element).map(([name, , , status]) => [name, status])).toEqual([['Ana', 'Al día']]);
  });

  it('shouldShowOneGenericErrorAndHideSuggestionsWhenTheBalanceCannotBeLoaded', async () => {
    TestBed.configureTestingModule({
      imports: [BalanceListComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(BalanceListComponent);
    fixture.componentRef.setInput('group', CASA);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http
      .expectOne('/api/v1/groups/grp_casa/members')
      .flush({ data: MEMBERS, meta: { requestId: 'req_1' } });
    http
      .expectOne('/api/v1/groups/grp_casa/balances')
      .flush(null, { status: 500, statusText: 'Server Error' });
    http
      .expectOne('/api/v1/groups/grp_casa/settlements')
      .flush({ data: [], meta: { requestId: 'req_1' } });
    http
      .expectOne('/api/v1/groups/grp_casa/settlement-suggestions')
      .flush(null, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text(fixture.nativeElement.querySelector('[data-testid="balances-error"]'))).toContain(
      TEXTS.errors.generic,
    );
    expect(fixture.nativeElement.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('section.suggestions')).toBeNull();
  });

  it('shouldShowOneGenericErrorAndHideSuggestionsWhenTheGroupIsNoLongerAccessible', async () => {
    TestBed.configureTestingModule({
      imports: [BalanceListComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(BalanceListComponent);
    fixture.componentRef.setInput('group', CASA);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const body = { error: { code: 'GROUP_NOT_FOUND', message: 'x' }, meta: { requestId: 'req_1' } };
    for (const path of ['members', 'balances', 'settlements', 'settlement-suggestions']) {
      http
        .expectOne(`/api/v1/groups/grp_casa/${path}`)
        .flush(body, { status: 404, statusText: 'Not Found' });
    }
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text(fixture.nativeElement.querySelector('[data-testid="balances-error"]'))).toContain(
      TEXTS.errors.generic,
    );
    expect(fixture.nativeElement.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('section.suggestions')).toBeNull();
  });
});

it('shouldCountFormerMembersWithoutVisibleRowsWhenNumberingBalancesAndSuggestions', async () => {
  const element = await render(
    [
      balance('usr_ana', '50', '0', '50'),
      balance('former-c', '0', '50', '-50'),
      balance('former-a', '10', '10', '0'),
    ],
    MEMBERS,
    [{ fromUser: 'former-c', toUser: 'usr_ana', amount: '50' }],
    [{ fromUser: 'former-b', toUser: 'usr_ana', status: 'PENDING' }],
  );
  expect(rows(element).map(([name]) => name)).toEqual(['Ana', 'un exmiembro 3']);
  expect(text(element.querySelector('[data-testid="suggestion-item"]'))).toBe(
    'un exmiembro 3 le paga a Ana $ 50',
  );
});
