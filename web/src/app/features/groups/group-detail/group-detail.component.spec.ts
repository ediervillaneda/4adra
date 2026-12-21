import { BalancesService } from '../../../core/balances/balances.service';
import { CategoriesService } from '../../../core/categories/categories.service';
import { FAKE_CATEGORIES } from '../../../core/categories/categories.fixtures';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { signal } from '@angular/core';
import { CurrentProfileStore } from '../../../core/profile/current-profile.store';
import { GroupDetailComponent } from './group-detail.component';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../../shared/confirm-dialog.component';
import { ExpensesService } from '../../../core/expenses/expenses.service';
import { TEXTS } from '../../../shared/texts';

const CASA = {
  id: 'grp_casa',
  name: 'Casa compartida',
  description: 'Arriendo y servicios',
  defaultCurrency: 'COP',
  status: 'ACTIVE',
  role: 'MEMBER',
  createdAt: '2026-11-12T15:00:00.000Z',
  updatedAt: '2026-11-12T15:00:00.000Z',
};

const MEMBERS = [
  {
    userId: 'usr_alvaro',
    displayName: 'Álvaro',
    photoUrl: 'https://example.com/alvaro.png',
    role: 'ADMINISTRATOR',
    status: 'ACTIVE',
    joinedAt: '2026-11-12T15:00:00.000Z',
  },
  {
    userId: 'usr_ana',
    displayName: 'Ana',
    photoUrl: null,
    role: 'MEMBER',
    status: 'ACTIVE',
    joinedAt: '2026-11-12T15:00:00.000Z',
  },
  {
    userId: 'usr_beto',
    displayName: 'beto',
    photoUrl: null,
    role: 'READ_ONLY',
    status: 'ACTIVE',
    joinedAt: '2026-11-12T15:00:00.000Z',
  },
  {
    userId: 'usr_zoe',
    displayName: 'Zoe',
    photoUrl: null,
    role: 'OWNER',
    status: 'ACTIVE',
    joinedAt: '2026-11-12T15:00:00.000Z',
  },
];

const META = { meta: { requestId: 'req_1' } };

let http: HttpTestingController;

/** Lo que devuelve el diálogo "Cambiar rol" al cerrarse (undefined: cerrado sin cambios). */
let dialogResult: unknown;
let deletedExpenses: unknown[] = [];
let balanceRequests = 0;
let totalFails = false;
let queuedResults: unknown[] = [];
let openedDialogs: unknown[];
let closeDialog: ReturnType<typeof vi.fn>;
let confirmDialogData: Partial<ConfirmDialogData>;
/** Quién mira el detalle: así el componente sabe cuál es su propia fila. */
let currentUserId: string | null;
/** Cómo responde `CurrentProfileStore.load()`; por defecto, el perfil ya está cargado. */
let loadProfile: (profile: ReturnType<typeof signal<{ id: string } | null>>) => Promise<void>;

function render(userId: string | null = 'usr_otro'): ComponentFixture<GroupDetailComponent> {
  dialogResult = undefined;
  openedDialogs = [];
  closeDialog = vi.fn();
  confirmDialogData = {};
  currentUserId = userId;
  loadProfile ??= () => Promise.resolve();
  const profile = signal<{ id: string } | null>(
    currentUserId === null ? null : { id: currentUserId },
  );
  TestBed.configureTestingModule({
    imports: [GroupDetailComponent],
    providers: [
      { provide: CategoriesService, useValue: FAKE_CATEGORIES },
      provideRouter([]),
      { provide: MAT_DIALOG_DATA, useValue: confirmDialogData },
      { provide: MatDialogRef, useValue: { close: closeDialog } },
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ groupId: 'grp_casa' }) } },
      },
      {
        provide: CurrentProfileStore,
        useValue: { profile, load: () => loadProfile(profile) },
      },
      {
        provide: BalancesService,
        useValue: {
          getBalances: () => {
            balanceRequests += 1;
            return totalFails
              ? Promise.reject(new HttpErrorResponse({ status: 500 }))
              : Promise.resolve({ currency: 'COP', totalExpenses: '480000' });
          },
        },
      },
      // La lista de gastos (pestaña Gastos) tiene sus propias pruebas; aquí, un grupo sin gastos.
      {
        provide: ExpensesService,
        useValue: {
          listExpenses: (_groupId: string, status?: string) =>
            Promise.resolve(status === 'DELETED' ? deletedExpenses : []),
          restoreExpense: () => Promise.resolve(),
        },
      },
      {
        provide: MatDialog,
        useValue: {
          open: (_component: unknown, config: { data: unknown }) => {
            openedDialogs.push(config.data);
            return { afterClosed: () => of(queuedResults.shift() ?? dialogResult) };
          },
        },
      },
    ],
  });
  http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(GroupDetailComponent);
  fixture.detectChanges();
  return fixture;
}

async function respondWithCasa(
  fixture: ComponentFixture<GroupDetailComponent>,
  role = 'MEMBER',
  status = 'ACTIVE',
): Promise<HTMLElement> {
  http.expectOne('/api/v1/groups/grp_casa').flush({ data: { ...CASA, role, status }, ...META });
  http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: MEMBERS, ...META });
  await fixture.whenStable();
  fixture.detectChanges();
  await openTab(fixture, 'Miembros');
  return fixture.nativeElement as HTMLElement;
}

/** Abre una pestaña del detalle por su nombre (las pruebas de miembros miran la pestaña Miembros). */
async function openTab(
  fixture: ComponentFixture<GroupDetailComponent>,
  label: string,
): Promise<void> {
  const tab = Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]'),
  ).find((element) => element.textContent?.trim() === label);
  tab?.click();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

/** Abre la pestaña de gastos eliminados sin esperar: su carga queda pendiente hasta que la prueba responda. */
function clickDeletedTab(fixture: ComponentFixture<GroupDetailComponent>): void {
  (fixture.nativeElement as HTMLElement)
    .querySelector<HTMLElement>(`[role="tab"][aria-label="${TEXTS.expenses.deletedTitle}"]`)
    ?.click();
  fixture.detectChanges();
}

function tabLabels(element: HTMLElement): [string, boolean][] {
  return Array.from(element.querySelectorAll('[role="tab"]')).map((tab) => [
    tab.textContent?.trim() ?? '',
    tab.getAttribute('aria-selected') === 'true',
  ]);
}

/** Abre el popup del grupo y elige una acción; en `openedDialogs` queda solo la confirmación. */
function chooseGroupOption(element: HTMLElement, option: 'leave' | 'archive'): void {
  queuedResults.push(option);
  element.querySelector<HTMLAnchorElement>('[data-testid="edit-group"]')!.click();
  openedDialogs.shift();
}

describe('GroupDetailComponent', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    loadProfile = () => Promise.resolve();
    deletedExpenses = [];
    balanceRequests = 0;
    queuedResults = [];
  });

  afterEach(() => {
    http.verify();
  });

  it('shouldShowTheTotalSpentInTheHeader', async () => {
    const element = await respondWithCasa(render());

    expect(
      element
        .querySelector('[data-testid="total-expenses"]')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim(),
    ).toBe('Gasto total: COP$ 480.000');
  });

  it('shouldShowTheGroupWithoutTheTotalWhenItCannotBeLoaded', async () => {
    totalFails = true;

    const element = await respondWithCasa(render());

    totalFails = false;
    expect(element.querySelector('[data-testid="total-expenses"]')).toBeNull();
    expect(element.querySelector('h1')?.textContent).toContain('Casa');
  });

  it('shouldShowTheExpensesTabFirstAndSayThereAreNoExpensesYet', async () => {
    const fixture = render();
    http.expectOne('/api/v1/groups/grp_casa').flush({ data: CASA, ...META });
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: MEMBERS, ...META });
    await fixture.whenStable();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(tabLabels(element)).toEqual([
      ['Gastos', true],
      ['Balances', false],
      ['Pagos', false],
      ['Miembros', false],
      ['Reglas', false],
      ['delete', false],
    ]);
    expect(element.textContent).toContain('Todavía no hay gastos');
  });

  it.each([
    ['OWNER', 'ACTIVE', true],
    ['ADMINISTRATOR', 'ACTIVE', true],
    ['MEMBER', 'ACTIVE', true],
    ['READ_ONLY', 'ACTIVE', false],
    ['OWNER', 'ARCHIVED', false],
  ] as const)(
    'shouldOfferTheDeletedExpensesTabAfterRulesFor%sInA%sGroup',
    async (role, status, offered) => {
      const element = await respondWithCasa(render(), role, status);

      const tabs = Array.from(element.querySelectorAll('[role="tab"]'));
      const deleted = tabs.find(
        (tab) => tab.getAttribute('aria-label') === TEXTS.expenses.deletedTitle,
      );

      expect(deleted !== undefined).toBe(offered);
      if (offered) {
        // Solo el icono, al final, justo después de Reglas.
        expect(deleted?.textContent?.trim()).toBe('delete');
        expect(tabs.indexOf(deleted as Element)).toBe(tabs.length - 1);
        expect(tabs.at(-2)?.textContent?.trim()).toBe('Reglas');
      }
    },
  );

  it.each([
    ['OWNER', 'ACTIVE'],
    ['ADMINISTRATOR', 'ACTIVE'],
    ['MEMBER', 'ACTIVE'],
    ['READ_ONLY', 'ACTIVE'],
    ['OWNER', 'ARCHIVED'],
    ['READ_ONLY', 'ARCHIVED'],
  ] as const)('shouldOfferARulesTabAfterMembersToA%sInA%sGroup', async (role, status) => {
    const fixture = render();
    const element = await respondWithCasa(fixture, role, status);

    const labels = tabLabels(element).map(([label]) => label);
    expect(labels[labels.indexOf('Miembros') + 1]).toBe(TEXTS.rules.tabTitle);

    Array.from(element.querySelectorAll<HTMLElement>('[role="tab"]'))
      .find((tab) => tab.textContent?.trim() === TEXTS.rules.tabTitle)
      ?.click();
    fixture.detectChanges();
    http.expectOne('/api/v1/groups/grp_casa/calculation-profile').flush({
      data: {
        id: 'default',
        version: 1,
        name: 'Predeterminado',
        splitStrategy: 'EQUAL',
        balanceStrategy: 'CLASSIC',
        settlementStrategy: 'MINIMUM_TRANSACTIONS',
        currencyStrategy: 'HISTORIC_RATE',
        roundingStrategy: 'HALF_EVEN',
      },
      ...META,
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.querySelector('[data-testid="rules-profile"]')?.textContent?.trim()).toBe(
      'Predeterminado · versión 1',
    );
  });

  it('shouldLoadTheDeletedExpensesOnlyWhenTheirTabIsOpened', async () => {
    const fixture = render();
    await respondWithCasa(fixture, 'OWNER');
    http.expectNone('/api/v1/groups/grp_casa/members');

    clickDeletedTab(fixture);
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: MEMBERS, ...META });
    await fixture.whenStable();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      TEXTS.expenses.deletedEmpty,
    );
  });

  it('shouldRefreshTheHeaderTotalWhenAnExpenseIsRestoredFromItsTab', async () => {
    deletedExpenses = [
      {
        id: 'exp_1',
        title: 'Mercado',
        paidBy: 'usr_ana',
        originalAmount: '100',
        currency: 'COP',
        expenseDate: '2026-11-17T00:00:00.000Z',
        expenseTime: null,
        resourceVersion: 2,
      },
    ];
    const fixture = render();
    await respondWithCasa(fixture, 'OWNER');
    clickDeletedTab(fixture);
    http.expectOne('/api/v1/groups/grp_casa/members').flush({ data: MEMBERS, ...META });
    await fixture.whenStable();
    fixture.detectChanges();
    const before = balanceRequests;

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('li button')?.click();
    await fixture.whenStable();

    expect(balanceRequests).toBe(before + 1);
  });

  it('shouldShowGroupNameDescriptionAndCurrency', async () => {
    const element = await respondWithCasa(render());

    expect(element.querySelector('h1')?.textContent?.trim()).toBe('Casa compartida');
    expect(element.textContent).toContain('Arriendo y servicios');
    expect(element.textContent).toContain('COP');
  });

  it('shouldListMembersWithNamePhotoAndSpanishRoleLabel', async () => {
    const element = await respondWithCasa(render());

    const members = Array.from(element.querySelectorAll('[data-testid="member-item"]')).map(
      (item) => [
        item.querySelector('[data-testid="member-name"]')?.textContent?.trim(),
        item.querySelector('[data-testid="member-role"]')?.textContent?.trim(),
        item.querySelector('img')?.getAttribute('src') ?? null,
      ],
    );

    expect(members).toEqual([
      ['Álvaro', 'Administrador', 'https://example.com/alvaro.png'],
      ['Ana', 'Miembro', null],
      ['beto', 'Solo lectura', null],
      ['Zoe', 'Propietario', null],
    ]);
  });

  it('shouldShowLoadingThenGenericErrorOnOtherFailures', async () => {
    const fixture = render();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('Cargando…');

    const failure = { error: { code: 'INTERNAL_ERROR', message: 'Error interno.' }, ...META };
    http
      .expectOne('/api/v1/groups/grp_casa')
      .flush(failure, { status: 500, statusText: 'Internal Server Error' });
    http
      .match('/api/v1/groups/grp_casa/members')
      .forEach((request) =>
        request.flush(failure, { status: 500, statusText: 'Internal Server Error' }),
      );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.textContent).not.toContain('Cargando…');
    expect(element.textContent).toContain('Algo salió mal.');
    expect(element.querySelector('[data-testid="member-item"]')).toBeNull();
  });

  it('shouldShowGroupNotFoundWhenApiReturns404', async () => {
    const fixture = render();
    const notFound = {
      error: { code: 'GROUP_NOT_FOUND', message: 'Grupo no encontrado.' },
      ...META,
    };

    http
      .expectOne('/api/v1/groups/grp_casa')
      .flush(notFound, { status: 404, statusText: 'Not Found' });
    http
      .match('/api/v1/groups/grp_casa/members')
      .forEach((request) => request.flush(notFound, { status: 404, statusText: 'Not Found' }));
    await fixture.whenStable();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent?.trim()).toBe('Grupo no encontrado');
    expect(element.querySelector('[data-testid="member-item"]')).toBeNull();
    expect(element.querySelector<HTMLAnchorElement>('a[href="/"]')).not.toBeNull();
  });

  it('groupDetailShouldShowInviteLinkOnlyForOwnerAndAdministrator', async () => {
    const visibility: Record<string, string | null> = {};
    for (const role of ['OWNER', 'ADMINISTRATOR', 'MEMBER', 'READ_ONLY']) {
      TestBed.resetTestingModule();
      const element = await respondWithCasa(render(), role);
      const link = element.querySelector<HTMLAnchorElement>('[data-testid="invite-link"]');
      visibility[role] = link?.getAttribute('href') ?? null;
      http.verify();
    }

    expect(visibility).toEqual({
      OWNER: '/grupos/grp_casa/invitar',
      ADMINISTRATOR: '/grupos/grp_casa/invitar',
      MEMBER: null,
      READ_ONLY: null,
    });
  });

  it('groupDetailShouldShowShareInviteLinkOnlyForOwnerAndAdministrator', async () => {
    const visibility: Record<string, string | null> = {};
    for (const role of ['OWNER', 'ADMINISTRATOR', 'MEMBER', 'READ_ONLY']) {
      TestBed.resetTestingModule();
      const element = await respondWithCasa(render(), role);
      const button = element.querySelector('[data-testid="share-invite-link"]');
      visibility[role] = button?.textContent?.trim() ?? null;
      http.verify();
    }

    expect(visibility).toEqual({
      OWNER: 'Compartir enlace',
      ADMINISTRATOR: 'Compartir enlace',
      MEMBER: null,
      READ_ONLY: null,
    });
  });

  it('groupDetailShouldShowChangeRoleOnEveryMemberOnlyForOwner', async () => {
    const buttons: Record<string, number> = {};
    for (const role of ['OWNER', 'ADMINISTRATOR', 'MEMBER', 'READ_ONLY']) {
      TestBed.resetTestingModule();
      const element = await respondWithCasa(render(), role);
      buttons[role] = element.querySelectorAll('[data-testid="change-role"]').length;
      http.verify();
    }

    expect(buttons).toEqual({ OWNER: 4, ADMINISTRATOR: 0, MEMBER: 0, READ_ONLY: 0 });
  });

  it('groupDetailShouldReloadAfterRoleChangeAndHideOwnerActionsWhenOwnerDemotedThemself', async () => {
    const fixture = render();
    const element = await respondWithCasa(fixture, 'OWNER');
    const zoe = MEMBERS[3];
    dialogResult = { ...zoe, role: 'MEMBER' };

    element.querySelectorAll<HTMLButtonElement>('[data-testid="change-role"]')[3]?.click();
    expect(openedDialogs).toEqual([{ groupId: 'grp_casa', member: zoe }]);

    // El backend dice que ahora el actor es Member: la pantalla recarga y oculta las opciones.
    http.expectOne('/api/v1/groups/grp_casa').flush({ data: { ...CASA, role: 'MEMBER' }, ...META });
    http.expectOne('/api/v1/groups/grp_casa/members').flush({
      data: MEMBERS.map((member) =>
        member.userId === 'usr_zoe' ? { ...member, role: 'MEMBER' } : member,
      ),
      ...META,
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.querySelectorAll('[data-testid="change-role"]').length).toBe(0);
    expect(element.querySelector('[data-testid="share-invite-link"]')).toBeNull();
    const roles = Array.from(element.querySelectorAll('[data-testid="member-role"]')).map((role) =>
      role.textContent?.trim(),
    );
    expect(roles[3]).toBe('Miembro');
  });

  it('groupDetailShouldNotReloadWhenChangeRoleDialogClosesWithoutChanges', async () => {
    const fixture = render();
    const element = await respondWithCasa(fixture, 'OWNER');
    // Así cierra MatDialogClose un botón con `mat-dialog-close` sin valor.
    dialogResult = '';

    element.querySelector<HTMLButtonElement>('[data-testid="change-role"]')?.click();

    http.expectNone('/api/v1/groups/grp_casa');
    expect(element.querySelectorAll('[data-testid="change-role"]').length).toBe(4);
  });

  it('groupDetailShouldShowRemoveOnlyOnMembersTheActorCanRemoveExceptThemself', async () => {
    // Quien mira es Zoe (Owner), Álvaro (Administrator), Ana (Member) o beto (ReadOnly).
    const viewers = [
      ['OWNER', 'usr_zoe'],
      ['ADMINISTRATOR', 'usr_alvaro'],
      ['MEMBER', 'usr_ana'],
      ['READ_ONLY', 'usr_beto'],
    ] as const;
    const removable: Record<string, (string | undefined)[]> = {};
    for (const [role, userId] of viewers) {
      TestBed.resetTestingModule();
      const element = await respondWithCasa(render(userId), role);
      removable[role] = Array.from(element.querySelectorAll('[data-testid="member-item"]'))
        .filter((item) => item.querySelector('[data-testid="remove-member"]') !== null)
        .map((item) => item.querySelector('[data-testid="member-name"]')?.textContent?.trim());
      http.verify();
    }

    expect(removable).toEqual({
      OWNER: ['Álvaro', 'Ana', 'beto'],
      ADMINISTRATOR: ['Ana', 'beto'],
      MEMBER: [],
      READ_ONLY: [],
    });
  });

  it('groupDetailShouldRemoveAfterConfirmingAndReloadTheList', async () => {
    const fixture = render('usr_zoe');
    const element = await respondWithCasa(fixture, 'OWNER');
    dialogResult = true;

    const anaRow = Array.from(element.querySelectorAll('[data-testid="member-item"]'))[1];
    anaRow?.querySelector<HTMLButtonElement>('[data-testid="remove-member"]')?.click();
    const dialog = openedDialogs[0] as { title: string; confirm: () => Promise<void> };
    expect(dialog.title).toBe('¿Remover a «Ana» del grupo?');

    const confirmed = dialog.confirm();
    const request = http.expectOne('/api/v1/groups/grp_casa/members/usr_ana');
    expect(request.request.method).toBe('DELETE');
    request.flush({ data: { ...MEMBERS[1], status: 'REMOVED' }, ...META });
    await confirmed;

    http.expectOne('/api/v1/groups/grp_casa').flush({ data: { ...CASA, role: 'OWNER' }, ...META });
    http.expectOne('/api/v1/groups/grp_casa/members').flush({
      data: MEMBERS.filter((member) => member.userId !== 'usr_ana'),
      ...META,
    });
    await fixture.whenStable();
    fixture.detectChanges();

    const names = Array.from(element.querySelectorAll('[data-testid="member-name"]')).map((name) =>
      name.textContent?.trim(),
    );
    expect(names).toEqual(['Álvaro', 'beto', 'Zoe']);
  });

  it.each([
    ['leave-group', '/api/v1/groups/grp_casa/leave'],
    ['remove-member', '/api/v1/groups/grp_casa/members/usr_alvaro'],
  ])('groupDetailShouldSayTheGroupWasArchivedMeanwhile (%s)', async (action, url) => {
    // Otra pestaña (u otro Propietario) lo archivó con este detalle abierto.
    const fixture = render('usr_zoe');
    const element = await respondWithCasa(fixture, 'OWNER');

    if (action === 'leave-group') {
      chooseGroupOption(element, 'leave');
    } else {
      element.querySelector<HTMLButtonElement>(`[data-testid="${action}"]`)?.click();
    }
    const dialog = openedDialogs[0] as { confirm: () => Promise<void> };

    const confirmed = dialog.confirm();
    http
      .expectOne(url)
      .flush(
        { error: { code: 'GROUP_ARCHIVED', message: 'x' }, ...META },
        { status: 409, statusText: 'Conflict' },
      );

    await expect(confirmed).rejects.toThrow('El grupo está archivado.');
  });

  it('groupDetailShouldRejectRemovalWithTheBackendMessage', async () => {
    const fixture = render('usr_zoe');
    const element = await respondWithCasa(fixture, 'OWNER');

    element.querySelector<HTMLButtonElement>('[data-testid="remove-member"]')?.click();
    const dialog = openedDialogs[0] as { confirm: () => Promise<void> };

    const confirmed = dialog.confirm();
    http.expectOne('/api/v1/groups/grp_casa/members/usr_alvaro').flush(
      {
        error: { code: 'MEMBER_NOT_FOUND', message: 'Miembro no encontrado.' },
        ...META,
      },
      { status: 404, statusText: 'Not Found' },
    );

    await expect(confirmed).rejects.toThrow('Esa persona ya no es miembro del grupo.');
  });

  it('groupDetailShouldHideRemoveUntilItKnowsWhoIsViewing', async () => {
    // GET /me falla: sin saber cuál es la fila propia, no se ofrece "Remover" en ninguna.
    loadProfile = () => Promise.resolve();
    const element = await respondWithCasa(render(null), 'OWNER');

    expect(element.querySelectorAll('[data-testid="remove-member"]').length).toBe(0);
  });

  it('groupDetailShouldWaitForTheProfileBeforeShowingRemove', async () => {
    // El perfil llega después del grupo: whenStable lo espera y luego aparece "Remover".
    loadProfile = (profile) =>
      new Promise((resolve) =>
        setTimeout(() => {
          profile.set({ id: 'usr_zoe' });
          resolve();
        }, 50),
      );
    const element = await respondWithCasa(render(null), 'OWNER');

    const removable = Array.from(element.querySelectorAll('[data-testid="member-item"]'))
      .filter((item) => item.querySelector('[data-testid="remove-member"]') !== null)
      .map((item) => item.querySelector('[data-testid="member-name"]')?.textContent?.trim());
    expect(removable).toEqual(['Álvaro', 'Ana', 'beto']);
  });

  it('groupDetailShouldLeaveAfterConfirmingAndGoBackHome', async () => {
    const fixture = render('usr_ana');
    const element = await respondWithCasa(fixture, 'MEMBER');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    dialogResult = true;

    chooseGroupOption(element, 'leave');
    const dialog = openedDialogs[0] as { title: string; confirm: () => Promise<void> };
    expect(dialog.title).toBe('¿Salir de «Casa compartida»?');

    const confirmed = dialog.confirm();
    const request = http.expectOne('/api/v1/groups/grp_casa/leave');
    expect(request.request.method).toBe('POST');
    request.flush({ data: { ...MEMBERS[1], status: 'REMOVED' }, ...META });
    await confirmed;

    expect(navigate).toHaveBeenCalledWith(['/']);
    http.expectNone('/api/v1/groups/grp_casa');
  });

  it('groupDetailShouldExplainWhyTheOnlyOwnerCannotLeave', async () => {
    const fixture = render('usr_zoe');
    const element = await respondWithCasa(fixture, 'OWNER');

    chooseGroupOption(element, 'leave');
    const dialog = openedDialogs[0] as { confirm: () => Promise<void> };

    const confirmed = dialog.confirm();
    http.expectOne('/api/v1/groups/grp_casa/leave').flush(
      {
        error: { code: 'LAST_OWNER', message: 'El grupo necesita al menos un Propietario.' },
        ...META,
      },
      { status: 409, statusText: 'Conflict' },
    );

    await expect(confirmed).rejects.toThrow('El grupo necesita al menos un Propietario.');
  });

  it('shouldShowTheArchiveBalanceErrorAndKeepTheDialogOpen', async () => {
    const element = await respondWithCasa(render('usr_zoe'), 'OWNER');
    chooseGroupOption(element, 'archive');

    Object.assign(confirmDialogData, openedDialogs[0] as ConfirmDialogData);
    const dialog = TestBed.createComponent(ConfirmDialogComponent);
    dialog.detectChanges();
    const content = dialog.nativeElement as HTMLElement;
    content.querySelector<HTMLButtonElement>('[data-testid="confirm"]')?.click();
    http
      .expectOne('/api/v1/groups/grp_casa/archive')
      .flush(
        { error: { code: 'GROUP_HAS_BALANCES', message: 'Saldo pendiente.' }, ...META },
        { status: 409, statusText: 'Conflict' },
      );
    await dialog.whenStable();
    dialog.detectChanges();
    expect(content.querySelector('[role="alert"]')?.textContent).toBe(
      'Para archivar el grupo, primero todos deben quedar al día.',
    );
    expect(closeDialog).not.toHaveBeenCalled();
  });

  it.each([
    [
      'Leave',
      'leave-group',
      '/api/v1/groups/grp_casa/leave',
      'Para salir del grupo, primero debes quedar al día.',
    ],
    [
      'Removal',
      'remove-member',
      '/api/v1/groups/grp_casa/members/usr_alvaro',
      'Para remover a esta persona, primero debe quedar al día.',
    ],
  ])('shouldShow%sBalanceErrorAndKeepTheDialogOpen', async (_action, button, url, message) => {
    const element = await respondWithCasa(render('usr_zoe'), 'OWNER');
    if (button === 'leave-group') {
      chooseGroupOption(element, 'leave');
    } else {
      element.querySelector<HTMLButtonElement>(`[data-testid="${button}"]`)?.click();
    }

    Object.assign(confirmDialogData, openedDialogs[0] as ConfirmDialogData);
    const dialog = TestBed.createComponent(ConfirmDialogComponent);
    dialog.detectChanges();
    const content = dialog.nativeElement as HTMLElement;
    content.querySelector<HTMLButtonElement>('[data-testid="confirm"]')?.click();
    http
      .expectOne(url)
      .flush(
        { error: { code: 'MEMBER_HAS_BALANCE', message: 'Saldo pendiente.' }, ...META },
        { status: 409, statusText: 'Conflict' },
      );
    await dialog.whenStable();
    dialog.detectChanges();
    expect(content.querySelector('[role="alert"]')?.textContent).toBe(message);
    expect(closeDialog).not.toHaveBeenCalled();
  });

  it('groupDetailShouldTreatLeavingAGroupYouAreNoLongerInAsDone', async () => {
    // Te removieron (o saliste en otra pestaña): salir responde 404, que es justo lo que querías.
    const fixture = render('usr_ana');
    const element = await respondWithCasa(fixture, 'MEMBER');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    dialogResult = true;

    chooseGroupOption(element, 'leave');
    const dialog = openedDialogs[0] as { confirm: () => Promise<void> };

    const confirmed = dialog.confirm();
    http
      .expectOne('/api/v1/groups/grp_casa/leave')
      .flush(
        { error: { code: 'GROUP_NOT_FOUND', message: 'Grupo no encontrado.' }, ...META },
        { status: 404, statusText: 'Not Found' },
      );

    await expect(confirmed).resolves.toBeUndefined();
    expect(navigate).toHaveBeenCalledWith(['/']);
  });

  it('groupDetailShouldStayUnstableUntilTheNavigationHomeFinishes', async () => {
    const fixture = render('usr_ana');
    const element = await respondWithCasa(fixture, 'MEMBER');
    let arrivedHome = false;
    vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => {
            arrivedHome = true;
            resolve(true);
          }, 50),
        ),
    );
    dialogResult = true;

    chooseGroupOption(element, 'leave');
    await fixture.whenStable();

    expect(arrivedHome).toBe(true);
  });

  it('groupDetailShouldOfferTheGroupPopupToEveryRole', async () => {
    const links: Record<string, string | null> = {};
    for (const role of ['OWNER', 'ADMINISTRATOR', 'MEMBER', 'READ_ONLY']) {
      TestBed.resetTestingModule();
      const element = await respondWithCasa(render(), role);
      links[role] =
        element
          .querySelector<HTMLAnchorElement>('[data-testid="edit-group"]')
          ?.getAttribute('href') ?? null;
      http.verify();
    }

    expect(links).toEqual({
      OWNER: '/grupos/grp_casa/editar',
      ADMINISTRATOR: '/grupos/grp_casa/editar',
      MEMBER: '/grupos/grp_casa/editar',
      READ_ONLY: '/grupos/grp_casa/editar',
    });
  });

  it('groupDetailShouldShowArchivedBannerAndNoActionsForAnyRole', async () => {
    const actions = [
      'edit-group',
      'invite-link',
      'share-invite-link',
      'change-role',
      'remove-member',
      'leave-group',
      'archive-group',
    ];
    for (const role of ['OWNER', 'ADMINISTRATOR', 'MEMBER', 'READ_ONLY']) {
      TestBed.resetTestingModule();
      const element = await respondWithCasa(render(), role, 'ARCHIVED');

      expect(element.querySelector('[data-testid="archived-banner"]')?.textContent).toContain(
        'Grupo archivado',
      );
      expect(element.querySelectorAll('[data-testid="member-item"]')).toHaveLength(4);
      const shown = actions.filter((action) => element.querySelector(`[data-testid="${action}"]`));
      expect({ role, shown }).toEqual({ role, shown: [] });
      http.verify();
    }
  });

  it('groupDetailShouldArchiveAfterConfirmingAndGoBackHome', async () => {
    const fixture = render('usr_zoe');
    const element = await respondWithCasa(fixture, 'OWNER');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    dialogResult = true;

    chooseGroupOption(element, 'archive');
    const dialog = openedDialogs[0] as {
      title: string;
      message: string;
      confirm: () => Promise<void>;
    };
    expect(dialog.title).toBe('¿Archivar «Casa compartida»?');
    expect(dialog.message).toContain('No se puede deshacer');

    const confirmed = dialog.confirm();
    const request = http.expectOne('/api/v1/groups/grp_casa/archive');
    expect(request.request.method).toBe('POST');
    request.flush({ data: { ...CASA, role: 'OWNER', status: 'ARCHIVED' }, ...META });
    await confirmed;

    expect(navigate).toHaveBeenCalledWith(['/']);
  });

  it('shouldEditTheGroupInAPopupAndReloadItOnClose', async () => {
    const element = await respondWithCasa(render(), 'OWNER');
    const open = vi
      .spyOn(TestBed.inject(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => of(undefined) } as ReturnType<MatDialog['open']>);

    element.querySelector<HTMLAnchorElement>('[data-testid="edit-group"]')!.click();

    expect(open).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ data: { groupId: 'grp_casa' }, disableClose: true }),
    );
    http.expectOne('/api/v1/groups/grp_casa').flush(null, { status: 500, statusText: 'Error' });
    http.match(() => true);
  });

  it('shouldInviteInAPopupWithoutLeavingTheGroup', async () => {
    const element = await respondWithCasa(render(), 'OWNER');

    element.querySelector<HTMLAnchorElement>('[data-testid="invite-link"]')!.click();

    expect(openedDialogs).toEqual([{ groupId: 'grp_casa' }]);
  });

  it('shouldReloadTheGroupWhenRetryIsPressedAfterAFailure', async () => {
    const fixture = render();
    const failure = { error: { code: 'INTERNAL_ERROR', message: 'Error interno.' }, ...META };
    http
      .expectOne('/api/v1/groups/grp_casa')
      .flush(failure, { status: 500, statusText: 'Internal Server Error' });
    http
      .match('/api/v1/groups/grp_casa/members')
      .forEach((request) =>
        request.flush(failure, { status: 500, statusText: 'Internal Server Error' }),
      );
    await fixture.whenStable();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    element.querySelector<HTMLButtonElement>('[data-testid="retry"]')!.click();
    await respondWithCasa(fixture);

    expect(element.querySelector('[data-testid="retry"]')).toBeNull();
    expect(element.querySelector('[data-testid="member-item"]')).not.toBeNull();
  });
});
