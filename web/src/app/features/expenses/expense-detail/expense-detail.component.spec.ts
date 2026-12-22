import { describe, it, expect, vi } from 'vitest';
import { CategoriesService } from '../../../core/categories/categories.service';
import { FAKE_CATEGORIES } from '../../../core/categories/categories.fixtures';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { ExpenseDetailComponent } from './expense-detail.component';
import { TEXTS } from '../../../shared/texts';

const MEMBERS = ['Ana', 'Juan'].map((name) => ({
  userId: `usr_${name.toLowerCase()}`,
  displayName: name,
  photoUrl: null,
  role: 'MEMBER',
  status: 'ACTIVE',
  joinedAt: '2026-11-12T15:00:00.000Z',
}));

function expense(
  paidBy: string,
  shares: [string, string][],
  expenseTime: string | null = null,
): unknown {
  return {
    id: 'exp_1',
    groupId: 'grp_casa',
    title: 'Mercado',
    description: 'Para la semana',
    categoryId: null,
    paidBy,
    originalAmount: '100',
    currency: 'COP',
    expenseDate: '2026-11-17T00:00:00.000Z',
    expenseTime,
    split: {
      type: 'EQUAL',
      participants: shares.map(([userId, amount]) => ({ userId, amount })),
    },
    status: 'ACTIVE',
    resourceVersion: 2,
  };
}

const META = { meta: { requestId: 'req_1' } };

/** Texto con los espacios duros de Intl.NumberFormat convertidos en normales. */
function text(element: Element | null): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

const GROUP_NOT_FOUND = { error: { code: 'GROUP_NOT_FOUND', message: 'x' }, ...META };

function listMembers(http: HttpTestingController): void {
  http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: MEMBERS, ...META });
}

async function render(
  respond: (http: HttpTestingController) => void,
  respondMembers = listMembers,
  group = { role: 'MEMBER', status: 'ACTIVE' },
): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [ExpenseDetailComponent],
    providers: [
      { provide: CategoriesService, useValue: FAKE_CATEGORIES },
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { paramMap: convertToParamMap({ groupId: 'grp_casa', expenseId: 'exp_1' }) },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ExpenseDetailComponent);
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  http.expectOne('/api/v1/groups/grp_casa').flush({ data: group, ...META });
  respondMembers(http);
  respond(http);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

function found(body: unknown): (http: HttpTestingController) => void {
  return (http) =>
    http.expectOne('/api/v1/groups/grp_casa/expenses/exp_1').flush({ data: body, ...META });
}

function failing(status: number): (http: HttpTestingController) => void {
  return (http) =>
    http
      .expectOne('/api/v1/groups/grp_casa/expenses/exp_1')
      .flush(null, { status, statusText: 'Error' });
}

function shares(element: HTMLElement): [string, string][] {
  return Array.from(element.querySelectorAll('[data-testid="share"]')).map((row) => [
    text(row.querySelector('[data-testid="share-name"]')),
    text(row.querySelector('[data-testid="share-amount"]')),
  ]);
}

describe('ExpenseDetailComponent', () => {
  it.each([
    ['MEMBER', 'ACTIVE', true],
    ['READ_ONLY', 'ACTIVE', false],
    ['OWNER', 'ARCHIVED', false],
  ])(
    'should respect edit permissions for %s in a group that is %s',
    async (role, status, allowed) => {
      const element = await render(found(expense('usr_ana', [])), listMembers, { role, status });
      const link = element.querySelector('a[href="/grupos/grp_casa/gastos/exp_1/editar"]');
      expect(text(link)).toBe(allowed ? 'Editar' : '');
      expect(text(element.querySelector('[data-testid="delete-expense"]'))).toBe(
        allowed ? 'Eliminar' : '',
      );
    },
  );

  it.each(['cancel', 'confirm', 'stale'])('should handle deletion outcome %s', async (outcome) => {
    const element = await render(found(expense('usr_ana', [])));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const button = element.querySelector<HTMLButtonElement>('[data-testid="delete-expense"]')!;
    expect(text(button)).toBe('Eliminar');
    button.click();
    TestBed.tick();
    const action = outcome === 'cancel' ? 'cancel' : 'confirm';
    document
      .querySelector<HTMLButtonElement>(`mat-dialog-container [data-testid="${action}"]`)!
      .click();
    const http = TestBed.inject(HttpTestingController);
    if (outcome !== 'cancel') {
      const request = http.expectOne({
        method: 'DELETE',
        url: '/api/v1/groups/grp_casa/expenses/exp_1',
      });
      expect(request.request.headers.get('If-Match')).toBe('2');
      if (outcome === 'stale') {
        request.flush(
          { error: { code: 'STALE_VERSION' } },
          { status: 409, statusText: 'Conflict' },
        );
      } else {
        request.flush({ data: { deleted: true }, ...META });
      }
    }
    await vi.waitFor(() => {
      TestBed.tick();
      if (outcome === 'stale') {
        expect(text(document.querySelector('mat-dialog-container [role="alert"]'))).toBe(
          TEXTS.expenses.staleVersion,
        );
      } else {
        expect(document.querySelector('mat-dialog-container')).toBeNull();
      }
      if (outcome === 'confirm') {
        expect(navigate).toHaveBeenCalledWith(['/grupos', 'grp_casa']);
      } else {
        expect(navigate).not.toHaveBeenCalled();
      }
    });
    http.verify();
  });

  it.each([
    ['GROUP_ARCHIVED', 409, 'El grupo está archivado.'],
    ['PERMISSION_DENIED', 403, 'No tienes permiso para eliminar gastos en este grupo.'],
    ['GROUP_NOT_FOUND', 404, 'Grupo no encontrado'],
    ['EXPENSE_NOT_FOUND', 404, 'Gasto no encontrado'],
    ['UNKNOWN_ERROR', 500, TEXTS.errors.generic],
  ])('should show the deletion error for %s in the dialog', async (code, status, message) => {
    const element = await render(found(expense('usr_ana', [])));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    element.querySelector<HTMLButtonElement>('[data-testid="delete-expense"]')!.click();
    TestBed.tick();
    document
      .querySelector<HTMLButtonElement>('mat-dialog-container [data-testid="confirm"]')!
      .click();

    const http = TestBed.inject(HttpTestingController);
    http
      .expectOne({ method: 'DELETE', url: '/api/v1/groups/grp_casa/expenses/exp_1' })
      .flush({ error: { code } }, { status, statusText: 'Error' });

    await vi.waitFor(() => {
      TestBed.tick();
      expect(text(document.querySelector('mat-dialog-container [role="alert"]'))).toBe(message);
    });
    expect(navigate).not.toHaveBeenCalled();
    http.verify();
  });

  it('shouldShowTheExpenseAndWhatEachParticipantOwes', async () => {
    const element = await render(
      found(
        expense('usr_juan', [
          ['usr_juan', '50'],
          ['usr_ana', '50'],
        ]),
      ),
    );

    expect(text(element.querySelector('h1'))).toBe('Mercado');
    expect(text(element.querySelector('[data-testid="detail-amount"]'))).toBe('$ 100');
    expect(text(element.querySelector('[data-testid="detail-meta"]'))).toBe(
      '17 nov 2026 · Pagó Juan',
    );
    expect(text(element.querySelector('[data-testid="detail-description"]'))).toBe(
      'Para la semana',
    );
    // En el orden de la lista de miembros.
    expect(shares(element)).toEqual([
      ['Ana', '$ 50'],
      ['Juan', '$ 50'],
    ]);
    expect(element.querySelector('a[href="/grupos/grp_casa"]')?.getAttribute('aria-label')).toBe(
      TEXTS.expenses.backToGroup,
    );
  });

  it('shouldShowTheTimeNextToTheDateOnlyWhenTheExpenseHasOne', async () => {
    const element = await render(found(expense('usr_juan', [['usr_juan', '100']], '18:45')));

    expect(text(element.querySelector('[data-testid="detail-meta"]'))).toBe(
      '17 nov 2026, 18:45 · Pagó Juan',
    );
  });

  it('shouldShowThePercentageOfEachShare', async () => {
    const body = expense('usr_ana', []) as { split: unknown };
    body.split = {
      type: 'PERCENTAGE',
      participants: [
        { userId: 'usr_ana', amount: '66', percentage: '66.5' },
        { userId: 'usr_juan', amount: '34', percentage: '33.5' },
      ],
    };
    const element = await render(found(body));

    expect(
      Array.from(element.querySelectorAll('[data-testid="share-percentage"]')).map(text),
    ).toEqual(['66,5 %', '33,5 %']);
  });

  it('shouldShowEachPersonsFixedAmountOrPercentageAndPartInTheExpenseDetail', async () => {
    const body = expense('usr_ana', []) as { split: unknown };
    body.split = {
      type: 'CUSTOM',
      participants: [
        { userId: 'usr_ana', amount: '50000' },
        { userId: 'usr_juan', amount: '75000', percentage: '50' },
      ],
    };
    const element = await render(found(body));

    const rows = Array.from(element.querySelectorAll('[data-testid="share"]'));
    expect(rows.map((row) => text(row.querySelector('[data-testid="share-fixed"]')))).toEqual([
      'Importe fijo',
      '',
    ]);
    expect(rows.map((row) => text(row.querySelector('[data-testid="share-percentage"]')))).toEqual([
      '',
      '50 %',
    ]);
  });

  it('shouldShowTheShareCountWithSingularAndPlural', async () => {
    const body = expense('usr_ana', []) as { split: unknown };
    body.split = {
      type: 'SHARES',
      participants: [
        { userId: 'usr_ana', amount: '33', shares: 1 },
        { userId: 'usr_juan', amount: '67', shares: 2 },
      ],
    };
    const element = await render(found(body));

    expect(Array.from(element.querySelectorAll('[data-testid="share-count"]')).map(text)).toEqual([
      '1 parte',
      '2 partes',
    ]);
  });

  it('shouldShowFormerMembersAsUnExmiembro', async () => {
    const element = await render(
      found(
        expense('usr_zoe', [
          ['usr_zoe', '50'],
          ['usr_ana', '50'],
        ]),
      ),
    );

    expect(text(element.querySelector('[data-testid="detail-meta"]'))).toContain(
      'Pagó un exmiembro',
    );
    expect(shares(element)).toEqual([
      ['Ana', '$ 50'],
      ['un exmiembro', '$ 50'],
    ]);
  });

  it('shouldSayTheExpenseWasNotFoundAndLinkBackToTheGroup', async () => {
    const element = await render(failing(404));

    expect(text(element.querySelector('h1'))).toBe('Gasto no encontrado');
    expect(element.querySelector('a')?.getAttribute('href')).toBe('/grupos/grp_casa');
  });

  it('shouldShowTheGenericErrorOnOtherFailures', async () => {
    const element = await render(failing(500));

    expect(text(element.querySelector('[data-testid="detail-error"]'))).toContain(
      TEXTS.errors.generic,
    );
  });

  it('shouldNotStayLoadingWhenTheGroupIsNotAccessible', async () => {
    const element = await render(failing(404), (http) =>
      http
        .expectOne('/api/v1/groups/grp_casa/members')
        .flush(GROUP_NOT_FOUND, { status: 404, statusText: 'Not Found' }),
    );

    expect(text(element.querySelector('h1'))).toBe('Gasto no encontrado');
    expect(element.querySelector('a')?.getAttribute('href')).toBe('/grupos/grp_casa');
  });

  it('shouldReloadTheExpenseWhenRetryIsPressed', async () => {
    const element = await render(failing(500));
    element.querySelector<HTMLButtonElement>('[data-testid="retry"]')!.click();
    const http = TestBed.inject(HttpTestingController);
    http
      .expectOne('/api/v1/groups/grp_casa')
      .flush({ data: { role: 'MEMBER', status: 'ACTIVE' }, ...META });
    listMembers(http);
    found(expense('usr_ana', []))(http);
    await TestBed.inject(ApplicationRef).whenStable();
    TestBed.tick();

    expect(element.querySelector('[data-testid="detail-error"]')).toBeNull();
    expect(element.textContent).toContain('Mercado');
  });
});
