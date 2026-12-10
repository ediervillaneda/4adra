import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';
import { TEXTS } from '../../../shared/texts';
import { DeletedExpensesComponent } from './deleted-expenses.component';

const PATH = '/api/v1/groups/grp_casa/expenses';
const EXPENSE = {
  id: 'exp_1',
  title: 'Mercado',
  paidBy: 'usr_former',
  originalAmount: '150000',
  currency: 'COP',
  expenseDate: '2026-11-17T00:00:00.000Z',
  resourceVersion: 2,
};

function setup() {
  TestBed.configureTestingModule({
    imports: [DeletedExpensesComponent],
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ groupId: 'grp_casa' }) } },
      },
    ],
  });
  const fixture = TestBed.createComponent(DeletedExpensesComponent);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  return { fixture, http, screen: fixture.nativeElement as HTMLElement };
}

describe('DeletedExpensesComponent', () => {
  afterEach(() => {
    try {
      TestBed.inject(HttpTestingController).verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('shouldShowLoadingUntilExpensesAndMembersAreLoaded', async () => {
    const { fixture, http, screen } = setup();
    expect(screen.textContent).toContain(TEXTS.loading);
    http.expectOne(`${PATH}?status=DELETED`).flush({ data: [] });
    fixture.detectChanges();
    expect(screen.textContent).toContain(TEXTS.loading);
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: [] });
    await fixture.whenStable();
    expect(screen.textContent).not.toContain(TEXTS.loading);
    expect(screen.textContent).toContain(TEXTS.expenses.deletedEmpty);
  });

  it('shouldNameTheRestoreButtonWithTheExpenseTitle', async () => {
    const { fixture, http, screen } = setup();
    http.expectOne(`${PATH}?status=DELETED`).flush({ data: [EXPENSE] });
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: [] });
    await fixture.whenStable();
    expect(screen.querySelector('button')?.getAttribute('aria-label')).toBe('Restaurar Mercado');
  });

  it('shouldAnnounceRestorationAndFocusTheHeadingAfterRemovingTheRow', async () => {
    const { fixture, http, screen } = setup();
    const status = screen.querySelector('[role="status"]');
    http.expectOne(`${PATH}?status=DELETED`).flush({ data: [EXPENSE] });
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: [] });
    await fixture.whenStable();
    const button = screen.querySelector('button')!;
    button.focus();
    button.click();
    http.expectOne(`${PATH}/exp_1/restore`).flush({ data: { restored: true } });
    await fixture.whenStable();
    expect(screen.querySelector('li')).toBeNull();
    expect(screen.querySelector('[role="status"]')).toBe(status);
    expect(status?.textContent).toContain('Se restauró Mercado.');
    expect(document.activeElement).toBe(screen.querySelector('h1'));
  });

  it('shouldShowFormerPayerAndRestoreWithoutConfirmation', async () => {
    const { fixture, http, screen } = setup();
    http.expectOne(`${PATH}?status=DELETED`).flush({ data: [EXPENSE] });
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: [] });
    await fixture.whenStable();
    const row = screen.querySelector('li')!;
    expect(row.textContent?.replace(/\s+/g, ' ')).toContain('Mercado');
    expect(row.textContent?.replace(/\s+/g, ' ')).toContain('$ 150.000');
    expect(row.textContent).toContain('17 nov 2026');
    expect(row.textContent).toContain('Pagó un exmiembro');
    expect(screen.querySelector('a')?.getAttribute('href')).toBe('/grupos/grp_casa');

    const button = row.querySelector('button')!;
    button.click();
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    const restore = http.expectOne(`${PATH}/exp_1/restore`);
    expect(restore.request.method).toBe('POST');
    expect(restore.request.headers.get('If-Match')).toBe('2');
    expect(restore.request.headers.has('Idempotency-Key')).toBe(false);
    restore.flush({ data: { restored: true } });
    await fixture.whenStable();
    expect(screen.querySelector('li')).toBeNull();
    expect(screen.textContent).toContain(TEXTS.expenses.deletedEmpty);
  });

  it.each([
    [409, 'STALE_VERSION', 'Este gasto cambió. Vuelve a abrir la lista de gastos eliminados.'],
    [409, 'GROUP_ARCHIVED', TEXTS.expenses.saveErrors['GROUP_ARCHIVED']],
    [403, 'PERMISSION_DENIED', 'No tienes permiso para restaurar gastos en este grupo.'],
    [404, 'GROUP_NOT_FOUND', TEXTS.expenses.saveErrors['GROUP_NOT_FOUND']],
    [404, 'EXPENSE_NOT_FOUND', TEXTS.expenses.notFoundTitle],
    [500, 'UNKNOWN', TEXTS.errors.generic],
  ] as const)('should show the restore error for %s %s', async (status, code, message) => {
    const { fixture, http, screen } = setup();
    http.expectOne(`${PATH}?status=DELETED`).flush({ data: [EXPENSE] });
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: [] });
    await fixture.whenStable();
    screen.querySelector('button')!.click();
    http
      .expectOne(`${PATH}/exp_1/restore`)
      .flush({ error: { code } }, { status, statusText: code });
    await fixture.whenStable();
    expect(screen.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(screen.querySelector('button')!.disabled).toBe(false);
  });

  it('shouldShowALoadErrorAndKeepTheBackLink', async () => {
    const { fixture, http, screen } = setup();
    http.expectOne(`${PATH}?status=DELETED`).flush({}, { status: 500, statusText: 'Error' });
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: [] });
    await fixture.whenStable();
    expect(screen.querySelector('[role="alert"]')?.textContent).toContain(
      TEXTS.expenses.deletedLoadError,
    );
    expect(screen.querySelector('a')?.getAttribute('href')).toBe('/grupos/grp_casa');
  });
});
