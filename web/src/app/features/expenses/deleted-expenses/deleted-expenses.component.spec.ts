import { ToastService } from '../../../shared/toast.service';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  expenseTime: null,
  resourceVersion: 2,
};

function setup() {
  TestBed.configureTestingModule({
    imports: [DeletedExpensesComponent],
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(DeletedExpensesComponent);
  fixture.componentRef.setInput('groupId', 'grp_casa');
  const restored = vi.fn();
  fixture.componentInstance.restored.subscribe(restored);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  return { fixture, http, restored, screen: fixture.nativeElement as HTMLElement };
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
    const success = vi
      .spyOn(TestBed.inject(ToastService), 'success')
      .mockImplementation(() => undefined);
    http.expectOne(`${PATH}?status=DELETED`).flush({ data: [EXPENSE] });
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: [] });
    await fixture.whenStable();
    const button = screen.querySelector('button')!;
    button.focus();
    button.click();
    http.expectOne(`${PATH}/exp_1/restore`).flush({ data: { restored: true } });
    await fixture.whenStable();
    expect(screen.querySelector('li')).toBeNull();
    expect(success).toHaveBeenCalledWith('Se restauró Mercado.');
    expect(document.activeElement).toBe(screen.querySelector('h2'));
  });

  it('shouldShowFormerPayerAndRestoreWithoutConfirmation', async () => {
    const { fixture, http, restored, screen } = setup();
    http.expectOne(`${PATH}?status=DELETED`).flush({ data: [EXPENSE] });
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: [] });
    await fixture.whenStable();
    const row = screen.querySelector('li')!;
    expect(row.textContent?.replace(/\s+/g, ' ')).toContain('Mercado');
    expect(row.textContent?.replace(/\s+/g, ' ')).toContain('$ 150.000');
    expect(row.textContent).toContain('17 nov 2026');
    expect(row.textContent).toContain('Pagó un exmiembro');
    // Ya no es una pantalla aparte: no hay enlace de regreso al grupo.
    expect(screen.querySelector('a')).toBeNull();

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
    expect(restored).toHaveBeenCalledTimes(1);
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
    // Ya no es una pantalla aparte: no hay enlace de regreso al grupo.
    expect(screen.querySelector('a')).toBeNull();
  });

  it('shouldReloadTheDeletedExpensesWhenRetryIsPressed', async () => {
    const { fixture, http, screen } = setup();
    http.expectOne(`${PATH}?status=DELETED`).flush({}, { status: 500, statusText: 'Error' });
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: [] });
    await fixture.whenStable();

    screen.querySelector<HTMLButtonElement>('[data-testid="retry"]')!.click();
    http.expectOne(`${PATH}?status=DELETED`).flush({ data: [EXPENSE] });
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: [] });
    await fixture.whenStable();

    expect(screen.querySelector('[data-testid="retry"]')).toBeNull();
    expect(screen.querySelector('button')?.getAttribute('aria-label')).toBe('Restaurar Mercado');
  });
});
