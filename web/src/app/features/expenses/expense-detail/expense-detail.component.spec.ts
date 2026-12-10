import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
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

function expense(paidBy: string, shares: [string, string][]): unknown {
  return {
    id: 'exp_1',
    groupId: 'grp_casa',
    title: 'Mercado',
    description: 'Para la semana',
    paidBy,
    originalAmount: '100',
    currency: 'COP',
    expenseDate: '2026-11-17T00:00:00.000Z',
    split: {
      type: 'EQUAL',
      participants: shares.map(([userId, amount]) => ({ userId, amount })),
    },
    status: 'ACTIVE',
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
    },
  );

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
    expect(text(element.querySelector('a[href="/grupos/grp_casa"]'))).toBe(
      TEXTS.expenses.backToGroup,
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

    expect(text(element.querySelector('[data-testid="detail-error"]'))).toBe(TEXTS.errors.generic);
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
});
