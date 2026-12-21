import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ToastService } from '../../../shared/toast.service';
import { CategoriesService } from '../../../core/categories/categories.service';
import { FAKE_CATEGORIES } from '../../../core/categories/categories.fixtures';
import { signal } from '@angular/core';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { CreateExpenseComponent } from './create-expense.component';
import { ExpenseValidationError, ExpensesService } from '../../../core/expenses/expenses.service';
import { GroupsService } from '../../../core/groups/groups.service';
import { CurrentProfileStore } from '../../../core/profile/current-profile.store';
import { ANA_PROFILE } from '../../../core/profile/profile.fixtures';
import { Expense, GroupMember, GroupSummary } from '../../../shared/api';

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

interface Fakes {
  createExpense: ReturnType<typeof vi.fn>;
  navigate: ReturnType<typeof vi.fn<Router['navigate']>>;
}

/** `realBackend`: el ExpensesService de verdad, contra HttpTestingController. */
async function render(
  fakes: Fakes,
  realBackend = false,
  expenseId?: string,
  split: Expense['split'] = {
    type: 'SHARES',
    participants: [{ userId: 'usr_ex', shares: 2, amount: '100' }],
  },
): Promise<ComponentFixture<CreateExpenseComponent>> {
  TestBed.configureTestingModule({
    imports: [CreateExpenseComponent],
    providers: [
      { provide: CategoriesService, useValue: FAKE_CATEGORIES },
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: convertToParamMap({
              groupId: 'grp_casa',
              ...(expenseId ? { expenseId } : {}),
            }),
          },
        },
      },
      {
        provide: GroupsService,
        useValue: {
          getGroup: () => Promise.resolve(CASA),
          listMembers: () =>
            Promise.resolve([member('usr_juan', 'Juan'), member('usr_ana', 'Ana Pérez')]),
        },
      },
      ...(realBackend
        ? [provideHttpClient(), provideHttpClientTesting()]
        : [{ provide: ExpensesService, useValue: { createExpense: fakes.createExpense } }]),
      {
        provide: CurrentProfileStore,
        useValue: { profile: signal(ANA_PROFILE), load: () => Promise.resolve() },
      },
    ],
  });
  vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(fakes.navigate);
  const fixture = TestBed.createComponent(CreateExpenseComponent);
  fixture.detectChanges();
  if (expenseId) {
    TestBed.inject(HttpTestingController)
      .expectOne(`/api/v1/groups/grp_casa/expenses/${expenseId}`)
      .flush({
        data: {
          id: expenseId,
          title: 'Mercado',
          originalAmount: '100',
          currency: 'COP',
          paidBy: 'usr_ex',
          description: 'Para la semana',
          expenseDate: '2026-11-17T00:00:00.000Z',
          expenseTime: '08:15',
          resourceVersion: 3,
          split,
        },
      });
  }
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function input(fixture: ComponentFixture<CreateExpenseComponent>, name: string): HTMLInputElement {
  return (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
    `[formControlName="${name}"]`,
  )!;
}

function type(
  fixture: ComponentFixture<CreateExpenseComponent>,
  name: string,
  value: string,
): void {
  const element = input(fixture, name);
  element.value = value;
  element.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

function payerSelect(fixture: ComponentFixture<CreateExpenseComponent>): HTMLSelectElement {
  return (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
    'select[formControlName="paidBy"]',
  )!;
}

function participantBoxes(
  fixture: ComponentFixture<CreateExpenseComponent>,
): { name: string; box: HTMLInputElement }[] {
  return Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="participant"]'),
  ).map((element) => ({
    name: element.querySelector('.who > span')!.textContent.trim(),
    box: element.querySelector<HTMLInputElement>('input[type="checkbox"]')!,
  }));
}

function participantsError(fixture: ComponentFixture<CreateExpenseComponent>): string {
  return (
    (fixture.nativeElement as HTMLElement)
      .querySelector('[data-testid="participants-error"]')
      ?.textContent.trim() ?? ''
  );
}

async function submit(fixture: ComponentFixture<CreateExpenseComponent>): Promise<void> {
  (fixture.nativeElement as HTMLElement).querySelector('form')!.dispatchEvent(new Event('submit'));
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('CreateExpenseComponent', () => {
  let fakes: Fakes;

  beforeEach(() => {
    TestBed.resetTestingModule();
    // Solo la fecha: "hoy" es el 18 de noviembre (hora local), aunque en UTC ya sea otro día.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 18, 22, 30));
    fakes = {
      createExpense: vi.fn(() => Promise.resolve({ id: 'exp_1' })),
      navigate: vi.fn<Router['navigate']>(() => Promise.resolve(true)),
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should keep a former member and send the full edited expense with its version', async () => {
    const fixture = await render(fakes, true, 'exp_1');
    expect(input(fixture, 'title').value).toBe('Mercado');
    expect(input(fixture, 'expenseTime').value).toBe('08:15');
    expect(payerSelect(fixture).value).toBe('usr_ex');
    expect(participantBoxes(fixture).find(({ name }) => name === 'un exmiembro')?.box.checked).toBe(
      true,
    );
    type(fixture, 'title', 'Mercado corregido');
    const saving = submit(fixture);
    const request = TestBed.inject(HttpTestingController).expectOne({
      method: 'PATCH',
      url: '/api/v1/groups/grp_casa/expenses/exp_1',
    });
    expect(request.request.headers.get('If-Match')).toBe('3');
    expect(request.request.body).toEqual({
      title: 'Mercado corregido',
      description: 'Para la semana',
      paidBy: 'usr_ex',
      amount: '100',
      currency: 'COP',
      expenseDate: '2026-11-17T00:00:00Z',
      expenseTime: '08:15',
      split: { type: 'SHARES', participants: [{ userId: 'usr_ex', shares: 2 }] },
    });
    request.flush({ data: { resourceVersion: 4 } });
    await saving;
    expect(fakes.navigate).toHaveBeenCalledWith(['/grupos', 'grp_casa', 'gastos', 'exp_1']);
  });

  it('should use the same stable numbering for former payers and participants', async () => {
    const fixture = await render(fakes, true, 'exp_1', {
      type: 'EQUAL',
      participants: [
        { userId: 'usr_ex', amount: '50' },
        { userId: 'usr_anterior', amount: '50' },
      ],
    });

    expect(
      Array.from(payerSelect(fixture).options)
        .slice(-2)
        .map((option) => [option.value, option.textContent.trim()]),
    ).toEqual([
      ['usr_anterior', 'un exmiembro 1'],
      ['usr_ex', 'un exmiembro 2'],
    ]);
    expect(payerSelect(fixture).selectedOptions[0].textContent.trim()).toBe('un exmiembro 2');
    expect(
      participantBoxes(fixture)
        .slice(-2)
        .map(({ name, box }) => [name, box.checked]),
    ).toEqual([
      ['un exmiembro 1', true],
      ['un exmiembro 2', true],
    ]);
  });

  it.each([
    [{ type: 'EQUAL', participants: [{ userId: 'usr_ex', amount: '100' }] }, undefined],
    [{ type: 'EXACT_AMOUNT', participants: [{ userId: 'usr_ex', amount: '100' }] }, '100'],
    [
      {
        type: 'PERCENTAGE',
        participants: [{ userId: 'usr_ex', amount: '100', percentage: '100' }],
      },
      '100',
    ],
  ] satisfies [Expense['split'], string | undefined][])(
    'should prefill the saved %j split',
    async (split, value) => {
      const fixture = await render(fakes, true, 'exp_1', split);
      expect(input(fixture, 'splitType').value).toBe(split.type);
      const participantInput = (
        fixture.nativeElement as HTMLElement
      ).querySelector<HTMLInputElement>('input.exact');
      expect(participantInput?.value).toBe(value);
    },
  );

  it('shouldPrefillTheCombinedSplitWhenEditingAnExpense', async () => {
    const split: Expense['split'] = {
      type: 'CUSTOM',
      participants: [
        { userId: 'usr_juan', amount: '60000', percentage: '100' },
        { userId: 'usr_ana', amount: '30000' },
      ],
    };

    const fixture = await render(fakes, true, 'exp_1', split);

    const element = fixture.nativeElement as HTMLElement;
    const field = (label: string): HTMLInputElement | null =>
      element.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
    expect(input(fixture, 'splitType').value).toBe('CUSTOM');
    expect(
      element.querySelector<HTMLSelectElement>('select[aria-label="Tipo de reparto de Juan"]')
        ?.value,
    ).toBe('PERCENT');
    expect(field('Porcentaje de Juan')?.value).toBe('100');
    expect(
      element.querySelector<HTMLSelectElement>('select[aria-label="Tipo de reparto de Ana Pérez"]')
        ?.value,
    ).toBe('FIXED');
    expect(field('Monto de Ana Pérez')?.value).toBe('30000');
  });

  it('should show the stale version warning and stay on the form', async () => {
    const fixture = await render(fakes, true, 'exp_1');
    const saving = submit(fixture);
    const request = TestBed.inject(HttpTestingController).expectOne({
      method: 'PATCH',
      url: '/api/v1/groups/grp_casa/expenses/exp_1',
    });
    request.flush({ error: { code: 'STALE_VERSION' } }, { status: 409, statusText: 'Conflict' });
    await saving;
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Este gasto cambió. Vuelve a abrirlo para ver lo nuevo.',
    );
    expect(fakes.navigate).not.toHaveBeenCalled();
  });

  it('shouldSendAnEqualExpensePaidByMeAmongEveryActiveMemberAndGoBackToTheGroup', async () => {
    const fixture = await render(fakes);
    expect(input(fixture, 'expenseDate').value).toBe('2026-11-18');
    expect(input(fixture, 'expenseTime').value).toBe('22:30');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('COP');

    type(fixture, 'title', '  Mercado  ');
    type(fixture, 'amount', '150000');
    type(fixture, 'description', 'Para la semana');
    await submit(fixture);

    expect(fakes.createExpense).toHaveBeenCalledWith(
      'grp_casa',
      {
        title: 'Mercado',
        description: 'Para la semana',
        paidBy: 'usr_ana',
        amount: '150000',
        currency: 'COP',
        expenseDate: '2026-11-18T00:00:00Z',
        expenseTime: '22:30',
        split: {
          type: 'EQUAL',
          participants: [{ userId: 'usr_juan' }, { userId: 'usr_ana' }],
        },
      },
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
    expect(fakes.navigate).toHaveBeenCalledWith(['/grupos', 'grp_casa']);
  });

  it('shouldSendTheChosenTimeAndNullWhenItIsCleared', async () => {
    const fixture = await render(fakes);
    type(fixture, 'title', 'Taxi');
    type(fixture, 'amount', '5000');

    type(fixture, 'expenseTime', '07:05');
    await submit(fixture);
    type(fixture, 'expenseTime', '');
    await submit(fixture);

    const times = fakes.createExpense.mock.calls.map(
      ([, request]) => (request as { expenseTime: string | null }).expenseTime,
    );
    expect(times).toEqual(['07:05', null]);
  });

  it('shouldSendACommaDecimalWithADotAndAnEmptyDescriptionAsNull', async () => {
    const fixture = await render(fakes);

    type(fixture, 'title', 'Taxi');
    type(fixture, 'amount', ' 33,34 ');
    await submit(fixture);

    expect(fakes.createExpense).toHaveBeenCalledWith(
      'grp_casa',
      expect.objectContaining({ amount: '33.34', description: null }),
      expect.any(String),
    );
  });

  it('shouldRetryWithTheSameIdempotencyKeyAndUseANewOneAfterAnEdit', async () => {
    fakes.createExpense
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 0, statusText: 'Unknown Error' }))
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 0, statusText: 'Unknown Error' }))
      .mockResolvedValueOnce({ id: 'exp_1' });
    const fixture = await render(fakes);
    type(fixture, 'title', 'Mercado');
    type(fixture, 'amount', '150000');

    await submit(fixture);
    await submit(fixture);
    type(fixture, 'amount', '160000');
    await submit(fixture);

    const keys = fakes.createExpense.mock.calls.map((call) => call[2] as string);
    expect(keys).toHaveLength(3);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(fakes.navigate).toHaveBeenCalledTimes(1);
  });

  it('shouldShowTheBackendRejectionNextToTheTitleOrTheAmount', async () => {
    const fixture = await render(fakes, true);
    const http = TestBed.inject(HttpTestingController);
    const element = fixture.nativeElement as HTMLElement;
    const rejectWith = async (error: unknown): Promise<void> => {
      // Sin esperar a whenStable: el envío queda pendiente hasta que llegue la respuesta.
      element.querySelector('form')!.dispatchEvent(new Event('submit'));
      http
        .expectOne('/api/v1/groups/grp_casa/expenses')
        .flush({ error, meta: { requestId: 'req_1' } }, { status: 400, statusText: 'Bad Request' });
      await fixture.whenStable();
      fixture.detectChanges();
    };
    type(fixture, 'title', ' ');
    type(fixture, 'amount', '150000.50');

    await rejectWith({
      code: 'VALIDATION_ERROR',
      message: 'La solicitud contiene valores inválidos.',
      details: [{ field: 'title', reason: 'length_1_to_120' }],
    });
    expect(errorNextTo(element, 'title')).toBe('Debe tener entre 1 y 120 caracteres.');

    type(fixture, 'title', 'Mercado');
    await rejectWith({ code: 'INVALID_AMOUNT', message: 'El monto debe ser positivo.' });
    expect(errorNextTo(element, 'amount')).toBe(
      'Escribe un monto mayor que cero, sin decimales en COP.',
    );
    expect(fakes.navigate).not.toHaveBeenCalled();
    http.verify();
  });

  it('shouldPreselectMeAsPayerAndEveryActiveMemberAsParticipant', async () => {
    const fixture = await render(fakes);

    expect(payerSelect(fixture).value).toBe('usr_ana');
    expect(
      Array.from(payerSelect(fixture).options).map((option) => option.textContent.trim()),
    ).toEqual(['Juan', 'Ana Pérez']);
    expect(participantBoxes(fixture).map(({ name, box }) => [name, box.checked])).toEqual([
      ['Juan', true],
      ['Ana Pérez', true],
    ]);
    expect(participantsError(fixture)).toBe('');
  });

  it('shouldSendTheChosenPayerAndOnlyTheCheckedParticipants', async () => {
    const fixture = await render(fakes);
    type(fixture, 'title', 'Cena');
    type(fixture, 'amount', '90000');

    // Paga Juan y Juan queda fuera del reparto.
    payerSelect(fixture).value = 'usr_juan';
    payerSelect(fixture).dispatchEvent(new Event('change'));
    participantBoxes(fixture)[0]!.box.click();
    fixture.detectChanges();
    await submit(fixture);

    expect(fakes.createExpense).toHaveBeenCalledWith(
      'grp_casa',
      expect.objectContaining({
        paidBy: 'usr_juan',
        split: { type: 'EQUAL', participants: [{ userId: 'usr_ana' }] },
      }),
      expect.any(String),
    );
  });

  it('shouldShowAMessageNextToParticipantsAndSendNothingWhenNoneIsChecked', async () => {
    const fixture = await render(fakes);
    type(fixture, 'title', 'Cena');
    type(fixture, 'amount', '90000');

    for (const { box } of participantBoxes(fixture)) {
      box.click();
    }
    fixture.detectChanges();
    await submit(fixture);

    expect(participantsError(fixture)).toBe('Elige al menos una persona.');
    expect(fakes.createExpense).not.toHaveBeenCalled();
    expect(fakes.navigate).not.toHaveBeenCalled();
  });

  it('shouldShowTheRejectionWhenAMemberIsNoLongerActive', async () => {
    const fixture = await render(fakes, true);
    const http = TestBed.inject(HttpTestingController);
    type(fixture, 'title', 'Cena');
    type(fixture, 'amount', '90000');

    (fixture.nativeElement as HTMLElement)
      .querySelector('form')!
      .dispatchEvent(new Event('submit'));
    http.expectOne('/api/v1/groups/grp_casa/expenses').flush(
      {
        error: {
          code: 'MEMBER_NOT_ACTIVE',
          message: 'El pagador o un participante no es miembro.',
        },
        meta: { requestId: 'req_1' },
      },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(participantsError(fixture)).toBe(
      'Quien pagó o alguien del reparto ya no es miembro del grupo. Vuelve a abrir el formulario.',
    );
    expect(fakes.navigate).not.toHaveBeenCalled();
    http.verify();
  });
  it('shouldDropTheInactiveMemberRejectionWhenThePayerChanges', async () => {
    fakes.createExpense.mockRejectedValueOnce(
      new ExpenseValidationError({ participants: 'Ya no es miembro.' }),
    );
    const fixture = await render(fakes);
    type(fixture, 'title', 'Cena');
    type(fixture, 'amount', '90000');
    await submit(fixture);
    expect(participantsError(fixture)).toBe('Ya no es miembro.');

    payerSelect(fixture).value = 'usr_juan';
    payerSelect(fixture).dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(participantsError(fixture)).toBe('');
  });

  it.each([
    [409, 'GROUP_ARCHIVED', 'El grupo está archivado.'],
    [403, 'PERMISSION_DENIED', 'No tienes permiso para registrar gastos en este grupo.'],
    [404, 'GROUP_NOT_FOUND', 'Grupo no encontrado'],
  ])('shouldSayWhyTheExpenseWasNotSavedOn%i%s', async (status, code, message) => {
    fakes.createExpense.mockRejectedValueOnce(
      new HttpErrorResponse({ status, error: { error: { code, message: code } } }),
    );
    const fixture = await render(fakes);
    type(fixture, 'title', 'Cena');
    type(fixture, 'amount', '90000');

    await submit(fixture);
    expect(formError(fixture)).toBe(message);
    expect(fakes.navigate).not.toHaveBeenCalled();

    await submit(fixture);
    expect(formError(fixture)).toBe('');
  });
  it('shouldSendTheExactAmountOfEachCheckedParticipant', async () => {
    const fixture = await render(fakes);
    type(fixture, 'title', 'Cena');
    type(fixture, 'amount', '90000');
    chooseSplit(fixture, 'EXACT_AMOUNT');
    typeExact(fixture, 'Juan', ' 30000 ');
    typeExact(fixture, 'Ana Pérez', '60000');

    await submit(fixture);

    expect(fakes.createExpense).toHaveBeenCalledWith(
      'grp_casa',
      expect.objectContaining({
        split: {
          type: 'EXACT_AMOUNT',
          participants: [
            { userId: 'usr_juan', amount: '30000' },
            { userId: 'usr_ana', amount: '60000' },
          ],
        },
      }),
      expect.any(String),
    );
  });

  it('shouldShowWhatIsMissingOrLeftOverWhileTypingTheAmounts', async () => {
    const fixture = await render(fakes);
    expect(remainder(fixture)).toBe('');
    type(fixture, 'amount', '90000');
    chooseSplit(fixture, 'EXACT_AMOUNT');
    expect(remainder(fixture)).toBe('Faltan $ 90.000 por repartir');

    typeExact(fixture, 'Juan', '30000');
    expect(remainder(fixture)).toBe('Faltan $ 60.000 por repartir');
    typeExact(fixture, 'Ana Pérez', '70000');
    expect(remainder(fixture)).toBe('Sobran $ 10.000');
    typeExact(fixture, 'Ana Pérez', '60000');
    expect(remainder(fixture)).toBe('Reparto completo');

    // Quien se desmarca ya no cuenta.
    participantBoxes(fixture)[0]!.box.click();
    fixture.detectChanges();
    expect(remainder(fixture)).toBe('Faltan $ 30.000 por repartir');
  });

  it('shouldShowTheRejectionNextToTheSplitAndDropItWhenAnAmountChanges', async () => {
    const fixture = await render(fakes, true);
    const http = TestBed.inject(HttpTestingController);
    type(fixture, 'title', 'Cena');
    type(fixture, 'amount', '90000');
    chooseSplit(fixture, 'EXACT_AMOUNT');

    (fixture.nativeElement as HTMLElement)
      .querySelector('form')!
      .dispatchEvent(new Event('submit'));
    http
      .expectOne('/api/v1/groups/grp_casa/expenses')
      .flush(
        { error: { code: 'INVALID_SPLIT', message: 'x' }, meta: { requestId: 'req_1' } },
        { status: 400, statusText: 'Bad Request' },
      );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(participantsError(fixture)).toBe(
      'Cada persona marcada necesita un monto mayor que cero y la suma debe ser el total. Escribe los montos sin puntos de miles.',
    );
    expect(fakes.navigate).not.toHaveBeenCalled();
    typeExact(fixture, 'Juan', '90000');
    expect(participantsError(fixture)).toBe('');
    // Con Ana todavía sin monto, aunque la suma cuadre no está completo.
    expect(remainder(fixture)).toBe('Falta el monto de alguien marcado');
    http.verify();
  });
  it('shouldDropTheSplitRejectionWhenTheTotalChanges', async () => {
    fakes.createExpense.mockRejectedValueOnce(
      new ExpenseValidationError({ participants: 'No cuadra.' }),
    );
    const fixture = await render(fakes);
    type(fixture, 'title', 'Cena');
    type(fixture, 'amount', '9000');
    await submit(fixture);
    expect(participantsError(fixture)).toBe('No cuadra.');

    type(fixture, 'amount', '90000');

    expect(participantsError(fixture)).toBe('');
  });
  it('shouldOfferTheCombinedSplitAndAskForAFixedAmountOrAPercentageForEachPerson', async () => {
    const fixture = await render(fakes);
    const element = fixture.nativeElement as HTMLElement;

    const splitOptions = Array.from(
      element.querySelectorAll('select[formControlName="splitType"] option'),
    ).map((option) => option.textContent?.trim());
    expect(splitOptions).toContain('Combinado');
    chooseSplit(fixture, 'CUSTOM');

    const kindOf = (name: string): HTMLSelectElement | null =>
      element.querySelector<HTMLSelectElement>(`select[aria-label="Tipo de reparto de ${name}"]`);
    expect(
      Array.from(kindOf('Juan')?.options ?? []).map((option) => [option.value, option.text.trim()]),
    ).toEqual([
      ['FIXED', 'Importe'],
      ['PERCENT', '%'],
    ]);
    expect(kindOf('Juan')?.value).toBe('FIXED');
    expect(element.querySelector('input[aria-label="Monto de Juan"]')).not.toBeNull();

    chooseKind(fixture, 'Juan', 'PERCENT');

    expect(element.querySelector('input[aria-label="Porcentaje de Juan"]')).not.toBeNull();
    expect(element.querySelector('input[aria-label="Monto de Juan"]')).toBeNull();
    // Cada persona elige lo suyo: Ana sigue con un importe fijo.
    expect(element.querySelector('input[aria-label="Monto de Ana Pérez"]')).not.toBeNull();
  });

  it('shouldShowWhatIsLeftToSplitWhileTyping', async () => {
    const fixture = await render(fakes);
    type(fixture, 'title', 'Hotel');
    type(fixture, 'amount', '90000');
    chooseSplit(fixture, 'CUSTOM');
    // Sin escribir nada, todos son importes fijos y falta el total.
    expect(remainder(fixture)).toBe('Faltan $ 90.000 por repartir');

    typeShare(fixture, 'Monto de Ana Pérez', '30000');
    chooseKind(fixture, 'Juan', 'PERCENT');
    // Tras el fijo quedan 60.000 y los porcentajes de los demás suman 100.
    expect(remainder(fixture)).toBe('Faltan 100 % por repartir');
    typeShare(fixture, 'Porcentaje de Juan', '40');
    expect(remainder(fixture)).toBe('Faltan 60 % por repartir');
    typeShare(fixture, 'Porcentaje de Juan', '100');
    expect(remainder(fixture)).toBe('Reparto completo');

    // Los fijos ya suman el total: no queda saldo para el porcentaje.
    typeShare(fixture, 'Monto de Ana Pérez', '90000');
    expect(remainder(fixture)).toBe('No queda nada por repartir con porcentajes');
    // Los fijos superan el total.
    typeShare(fixture, 'Monto de Ana Pérez', '100000');
    expect(remainder(fixture)).toBe('Sobran $ 10.000');
  });

  it('shouldSendFixedAmountsAndPercentagesAsACustomSplit', async () => {
    const fixture = await render(fakes);
    type(fixture, 'title', 'Hotel');
    type(fixture, 'amount', '90000');
    chooseSplit(fixture, 'CUSTOM');
    typeShare(fixture, 'Monto de Ana Pérez', '30000');
    chooseKind(fixture, 'Juan', 'PERCENT');
    typeShare(fixture, 'Porcentaje de Juan', '100');

    await submit(fixture);

    expect(fakes.createExpense).toHaveBeenCalledWith(
      'grp_casa',
      expect.objectContaining({
        split: {
          type: 'CUSTOM',
          participants: [
            { userId: 'usr_juan', percentage: '100' },
            { userId: 'usr_ana', amount: '30000' },
          ],
        },
      }),
      expect.any(String),
    );
  });

  it('shouldSendTheTypedPercentageOfEachCheckedParticipant', async () => {
    const fixture = await render(fakes);
    type(fixture, 'title', 'Hotel');
    type(fixture, 'amount', '90000');
    chooseSplit(fixture, 'PERCENTAGE');
    expect(remainder(fixture)).toBe('Faltan 100 % por repartir');
    typeShare(fixture, 'Porcentaje de Juan', '40');
    expect(remainder(fixture)).toBe('Faltan 60 % por repartir');
    typeShare(fixture, 'Porcentaje de Ana Pérez', '60,5');
    expect(remainder(fixture)).toBe('Sobran 0,5 %');
    typeShare(fixture, 'Porcentaje de Ana Pérez', '100');
    typeShare(fixture, 'Porcentaje de Juan', '');
    expect(remainder(fixture)).toBe('Falta el porcentaje de alguien marcado');
    typeShare(fixture, 'Porcentaje de Juan', '40');
    typeShare(fixture, 'Porcentaje de Ana Pérez', '60');
    expect(remainder(fixture)).toBe('Reparto completo');

    await submit(fixture);

    expect(fakes.createExpense).toHaveBeenCalledWith(
      'grp_casa',
      expect.objectContaining({
        split: {
          type: 'PERCENTAGE',
          participants: [
            { userId: 'usr_juan', percentage: '40' },
            { userId: 'usr_ana', percentage: '60' },
          ],
        },
      }),
      expect.any(String),
    );
  });

  it('shouldSendNumericSharesWithSeparateValuesFromOtherSplitTypes', async () => {
    const fixture = await render(fakes);
    type(fixture, 'title', 'Hotel');
    type(fixture, 'amount', '90000');
    chooseSplit(fixture, 'EXACT_AMOUNT');
    typeShare(fixture, 'Monto de Juan', '90000');
    chooseSplit(fixture, 'SHARES');
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      'input[aria-label="Partes de Juan"]',
    )!;
    expect(input.value).toBe('');
    expect(input.inputMode).toBe('numeric');
    expect(remainder(fixture)).toBe('');
    typeShare(fixture, 'Partes de Juan', '2');
    typeShare(fixture, 'Partes de Ana Pérez', '1');

    await submit(fixture);

    expect(fakes.createExpense).toHaveBeenCalledWith(
      'grp_casa',
      expect.objectContaining({
        split: {
          type: 'SHARES',
          participants: [
            { userId: 'usr_juan', shares: 2 },
            { userId: 'usr_ana', shares: 1 },
          ],
        },
      }),
      expect.any(String),
    );
  });

  it('shouldClearARejectedSharesSplitWhenTheValueChanges', async () => {
    const fixture = await render(fakes, true);
    const http = TestBed.inject(HttpTestingController);
    type(fixture, 'title', 'Hotel');
    type(fixture, 'amount', '90000');
    chooseSplit(fixture, 'SHARES');
    typeShare(fixture, 'Partes de Juan', '1.5');
    typeShare(fixture, 'Partes de Ana Pérez', '1');

    (fixture.nativeElement as HTMLElement)
      .querySelector('form')!
      .dispatchEvent(new Event('submit'));
    const request = http.expectOne('/api/v1/groups/grp_casa/expenses');
    expect(request.request.serializeBody()).toContain('{"userId":"usr_juan"}');
    request.flush(
      { error: { code: 'INVALID_SPLIT', message: 'x' }, meta: { requestId: 'req_1' } },
      { status: 400, statusText: 'Bad Request' },
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(participantsError(fixture)).toBe(
      'Cada persona marcada necesita un número entero de partes mayor que cero.',
    );
    typeShare(fixture, 'Partes de Juan', '2');
    expect(participantsError(fixture)).toBe('');
    http.verify();
  });

  it('shouldExplainARejectedPercentageSplit', async () => {
    const fixture = await render(fakes, true);
    const http = TestBed.inject(HttpTestingController);
    type(fixture, 'title', 'Hotel');
    type(fixture, 'amount', '90000');
    chooseSplit(fixture, 'PERCENTAGE');

    (fixture.nativeElement as HTMLElement)
      .querySelector('form')!
      .dispatchEvent(new Event('submit'));
    http
      .expectOne('/api/v1/groups/grp_casa/expenses')
      .flush(
        { error: { code: 'INVALID_SPLIT', message: 'x' }, meta: { requestId: 'req_1' } },
        { status: 400, statusText: 'Bad Request' },
      );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(participantsError(fixture)).toBe(
      'Cada persona marcada necesita un porcentaje mayor que cero, con hasta dos decimales, y la suma debe ser 100.',
    );
    http.verify();
  });

  it('shouldShowTheReasonWhenTheCombinedSplitDoesNotClose', async () => {
    const fixture = await render(fakes, true);
    const http = TestBed.inject(HttpTestingController);
    type(fixture, 'title', 'Hotel');
    type(fixture, 'amount', '90000');
    chooseSplit(fixture, 'CUSTOM');
    typeShare(fixture, 'Monto de Juan', '100000');
    typeShare(fixture, 'Monto de Ana Pérez', '1000');

    (fixture.nativeElement as HTMLElement)
      .querySelector('form')!
      .dispatchEvent(new Event('submit'));
    http
      .expectOne('/api/v1/groups/grp_casa/expenses')
      .flush(
        { error: { code: 'INVALID_SPLIT', message: 'x' }, meta: { requestId: 'req_1' } },
        { status: 400, statusText: 'Bad Request' },
      );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(participantsError(fixture)).toBe(
      'Cada persona marcada necesita un importe fijo o un porcentaje mayor que cero. Los importes fijos no pueden superar el total y los porcentajes suman 100 sobre lo que queda.',
    );
    // Corregir un valor quita el aviso.
    typeShare(fixture, 'Monto de Juan', '50000');
    expect(participantsError(fixture)).toBe('');
    http.verify();
  });
});

function formError(fixture: ComponentFixture<CreateExpenseComponent>): string {
  return (
    (fixture.nativeElement as HTMLElement)
      .querySelector('[data-testid="form-error"]')
      ?.textContent.trim() ?? ''
  );
}

function errorNextTo(element: HTMLElement, field: string): string {
  return element.querySelector(`[data-error="${field}"]`)?.textContent?.trim() ?? '';
}

function chooseKind(
  fixture: ComponentFixture<CreateExpenseComponent>,
  name: string,
  kind: 'FIXED' | 'PERCENT',
): void {
  const select = (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
    `select[aria-label="Tipo de reparto de ${name}"]`,
  )!;
  select.value = kind;
  select.dispatchEvent(new Event('change'));
  fixture.detectChanges();
}

function chooseSplit(fixture: ComponentFixture<CreateExpenseComponent>, value: string): void {
  const select = (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
    'select[formControlName="splitType"]',
  )!;
  select.value = value;
  select.dispatchEvent(new Event('change'));
  fixture.detectChanges();
}

function typeExact(
  fixture: ComponentFixture<CreateExpenseComponent>,
  name: string,
  value: string,
): void {
  const element = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
    `input[aria-label="Monto de ${name}"]`,
  )!;
  element.value = value;
  element.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

/** Texto con los espacios duros de Intl.NumberFormat convertidos en normales. */
function remainder(fixture: ComponentFixture<CreateExpenseComponent>): string {
  return (
    (fixture.nativeElement as HTMLElement)
      .querySelector('[data-testid="remainder"]')
      ?.textContent.replace(/\s+/g, ' ')
      .trim() ?? ''
  );
}

function typeShare(
  fixture: ComponentFixture<CreateExpenseComponent>,
  label: string,
  value: string,
): void {
  const element = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
    `input[aria-label="${label}"]`,
  )!;
  element.value = value;
  element.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

describe('categoría del gasto', () => {
  it('shouldOfferTheCatalogAndSendTheChosenCategory', async () => {
    TestBed.resetTestingModule();
    const fakes: Fakes = {
      createExpense: vi.fn(() => Promise.resolve({ id: 'exp_1' })),
      navigate: vi.fn<Router['navigate']>(() => Promise.resolve(true)),
    };
    const fixture = await render(fakes);
    const toast = vi.spyOn(TestBed.inject(ToastService), 'success');
    const trigger = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[data-testid="category"]',
    )!;
    trigger.click();
    await fixture.whenStable();
    const options = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
    const labels = options.map((option) =>
      option.querySelector('.option')!.firstChild!.textContent!.trim(),
    );
    expect(labels).toEqual(['∅ Sin categoría', '🛒 Mercado', '🚕 Taxis y Uber']);
    type(fixture, 'title', 'Viaje');
    type(fixture, 'amount', '100');
    options[2]!.click();
    fixture.detectChanges();
    expect(trigger.textContent).toContain('🚕');
    expect(trigger.textContent).not.toContain('Taxis');

    await submit(fixture);

    expect(fakes.createExpense).toHaveBeenCalledWith(
      'grp_casa',
      expect.objectContaining({ categoryId: 'taxi' }),
      expect.any(String),
    );
    expect(toast).toHaveBeenCalledWith('Gasto guardado');
  });
});
