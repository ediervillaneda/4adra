import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { GroupSummary, Settlement } from '../../shared/api';
import { SettlementListComponent } from './settlement-list.component';

const URL = '/api/v1/groups/grp_casa';
const GROUP: GroupSummary = {
  id: 'grp_casa',
  name: 'Casa',
  description: null,
  status: 'ACTIVE',
  role: 'MEMBER',
  defaultCurrency: 'COP',
  createdAt: '2026-11-12T00:00:00Z',
  updatedAt: '2026-11-12T00:00:00Z',
};
const PAYMENT: Settlement = {
  id: 'set_1',
  groupId: GROUP.id,
  fromUser: 'debtor',
  toUser: 'creditor',
  amount: '50',
  currency: 'COP',
  note: 'Viaje',
  status: 'PENDING',
  createdAt: GROUP.createdAt,
  confirmedAt: null,
  resourceVersion: 1,
  canConfirm: false,
  canCancel: false,
  canReject: false,
  canVoid: false,
  reversesId: null,
  reversedById: null,
};

function setUp(balanceIds = ['debtor', 'creditor']) {
  TestBed.configureTestingModule({
    imports: [SettlementListComponent],
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(SettlementListComponent);
  fixture.componentRef.setInput('group', GROUP);
  fixture.componentRef.setInput('actorId', 'debtor');
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  flushParticipants(http, balanceIds);
  return {
    fixture,
    http,
    element: fixture.nativeElement as HTMLElement,
  };
}

async function refresh(fixture: ComponentFixture<SettlementListComponent>) {
  await fixture.whenStable();
  fixture.detectChanges();
  TestBed.inject(ApplicationRef).tick();
}

function click(element: ParentNode, testId: string) {
  element.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!.click();
}

function setField(testId: string, value: string, event = 'input') {
  const field = document.querySelector<HTMLInputElement>(`[data-testid="${testId}"]`)!;
  field.value = value;
  field.dispatchEvent(new Event(event));
}

function envelope<T>(data: T) {
  return { data, meta: { requestId: 'req_1' } };
}

function flushSuggestions(http: HttpTestingController) {
  http
    .expectOne(`${URL}/settlement-suggestions`)
    .flush(envelope({ currency: 'COP', suggestions: [] }));
}

function flushParticipants(http: HttpTestingController, ids = ['debtor', 'creditor']) {
  flushSuggestions(http);
  http.expectOne(`${URL}/balances`).flush(envelope({ members: ids.map((userId) => ({ userId })) }));
  http.expectOne(`${URL}/members`).flush(
    envelope([
      { userId: 'debtor', displayName: 'Ana' },
      { userId: 'creditor', displayName: 'Juan' },
    ]),
  );
}

afterEach(() => TestBed.inject(HttpTestingController).verify());

it('shouldShowLoadingAndEmptyHistoryStates', async () => {
  const { fixture, http, element } = setUp();
  expect(element.querySelector('.history > [role="status"]')?.textContent).toContain(
    'Cargando pagos',
  );
  http.expectOne(`${URL}/settlements`).flush(envelope([]));
  await refresh(fixture);
  expect(element.textContent).toContain('Todavía no hay pagos registrados');
});

it('shouldShowAnErrorWhenTheHistoryCannotBeLoaded', async () => {
  const { fixture, http, element } = setUp();
  http.expectOne(`${URL}/settlements`).flush(null, { status: 500, statusText: 'Server Error' });
  await refresh(fixture);
  expect(element.querySelector('[role="alert"]')?.textContent).toContain('No se pudo cargar');
});

it('shouldShowPendingAndConfirmedPaymentsWithTheirNotes', async () => {
  const { fixture, http, element } = setUp();
  http
    .expectOne(`${URL}/settlements`)
    .flush(
      envelope([
        PAYMENT,
        { ...PAYMENT, id: 'set_2', status: 'CONFIRMED', confirmedAt: GROUP.updatedAt },
      ]),
    );
  await refresh(fixture);
  expect(element.textContent).toContain('Pendiente');
  expect(element.textContent).toContain('Confirmado');
  expect(element.textContent).toContain('Viaje');
});

it('shouldRegisterPaymentDisplayItPendingAndExplainRejection', async () => {
  const { fixture, http, element } = setUp();
  http.expectOne(`${URL}/settlements`).flush(envelope([]));
  await refresh(fixture);
  click(element, 'register-payment');
  TestBed.inject(ApplicationRef).tick();
  await refresh(fixture);
  setField('payment-to', 'creditor', 'change');
  setField('payment-amount', '100');
  TestBed.inject(ApplicationRef).tick();
  click(document, 'submit-payment');
  const rejected = http.expectOne(`${URL}/settlements`);
  expect(rejected.request.method).toBe('POST');
  expect(rejected.request.headers.has('Idempotency-Key')).toBe(true);
  expect(rejected.request.body).toEqual({ fromUser: 'debtor', toUser: 'creditor', amount: '100' });
  rejected.flush(
    { error: { code: 'SETTLEMENT_AMOUNT_EXCEEDS_DEBT' } },
    { status: 409, statusText: 'Conflict' },
  );
  await refresh(fixture);
  expect(
    document.querySelector('app-register-payment-dialog [role="alert"]')?.textContent,
  ).toContain('supera la deuda');
  setField('payment-amount', '50');
  TestBed.inject(ApplicationRef).tick();
  click(document, 'submit-payment');
  const registered = http.expectOne(`${URL}/settlements`);
  expect(registered.request.headers.get('Idempotency-Key')).not.toBe(
    rejected.request.headers.get('Idempotency-Key'),
  );
  registered.flush(envelope(PAYMENT));
  await vi.waitFor(() => {
    http.expectOne(`${URL}/settlements`).flush(null, { status: 500, statusText: 'Server Error' });
    flushParticipants(http);
  });
  await refresh(fixture);
  expect(element.querySelector('[role="alert"]')?.textContent).toContain('No se pudo cargar');
  expect(
    element.querySelector<HTMLButtonElement>('[data-testid="register-payment"]')?.disabled,
  ).toBe(true);
  await vi.waitFor(async () => {
    await refresh(fixture);
    expect(element.textContent).toContain('Pendiente');
  });
});

it('shouldOfferConfirmationOnlyWhenAllowedAndAskBeforeSending', async () => {
  const { fixture, http, element } = setUp();
  http
    .expectOne(`${URL}/settlements`)
    .flush(
      envelope([
        PAYMENT,
        { ...PAYMENT, id: 'set_allowed', canConfirm: true },
        { ...PAYMENT, id: 'set_done', status: 'CONFIRMED' },
      ]),
    );
  await refresh(fixture);
  expect(element.querySelectorAll('[data-testid="confirm-payment"]')).toHaveLength(1);
  click(element, 'confirm-payment');
  TestBed.inject(ApplicationRef).tick();
  expect(document.querySelector('mat-dialog-content')?.textContent).toContain('¿Confirmas');
  http.expectNone(`${URL}/settlements/set_allowed/confirm`);
  click(document, 'confirm');
  const request = http.expectOne(`${URL}/settlements/set_allowed/confirm`);
  expect(request.request.method).toBe('POST');
  expect(request.request.headers.get('If-Match')).toBe('1');
  expect(request.request.headers.has('Idempotency-Key')).toBe(true);
  request.flush(
    envelope({
      ...PAYMENT,
      id: 'set_allowed',
      status: 'CONFIRMED',
      canConfirm: false,
      resourceVersion: 2,
    }),
  );
  // Confirmar cambia lo que se debe: el panel vuelve a pedirse.
  await vi.waitFor(() => flushSuggestions(http));
  await refresh(fixture);
  expect(element.querySelectorAll('[data-testid="confirm-payment"]')).toHaveLength(0);
});

it('shouldRetryHistoryOnlyAfterAReadFails', async () => {
  const { fixture, http, element } = setUp();
  http.expectOne(`${URL}/settlements`).flush(null, { status: 500, statusText: 'Server Error' });
  await refresh(fixture);
  const retry = () =>
    Array.from(element.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Reintentar',
    );
  expect(retry()).toBeDefined();
  retry()!.click();
  flushParticipants(http);
  http.expectOne(`${URL}/settlements`).flush(envelope([PAYMENT]));
  await refresh(fixture);
  expect(retry()).toBeUndefined();
  expect(element.textContent).toContain('Pendiente');
});

it('shouldCloseTheDialogAndReloadHistoryAfterAStaleConfirmation', async () => {
  const { fixture, http, element } = setUp();
  http.expectOne(`${URL}/settlements`).flush(envelope([{ ...PAYMENT, canConfirm: true }]));
  await refresh(fixture);
  click(element, 'confirm-payment');
  TestBed.inject(ApplicationRef).tick();
  click(document, 'confirm');
  http
    .expectOne(`${URL}/settlements/set_1/confirm`)
    .flush({ error: { code: 'STALE_VERSION' } }, { status: 409, statusText: 'Conflict' });
  await vi.waitFor(() => {
    http.expectOne(`${URL}/settlements`).flush(envelope([{ ...PAYMENT, status: 'CONFIRMED' }]));
    flushParticipants(http);
  });
  await refresh(fixture);
  expect(element.textContent).toContain('Confirmado');
  expect(element.textContent).not.toContain('Pendiente');
  await vi.waitFor(() => expect(document.querySelector('mat-dialog-container')).toBeNull());
  expect(element.querySelector('[role="alert"]')?.textContent).toContain(
    'El pago o los balances cambiaron',
  );
});

it('shouldUseTheSameFormerMemberNumbersInHistoryAndRegistration', async () => {
  const { fixture, http, element } = setUp(['former-a', 'former-c']);
  http.expectOne(`${URL}/settlements`).flush(envelope([{ ...PAYMENT, fromUser: 'former-b' }]));
  await refresh(fixture);
  expect(element.querySelector('strong')?.textContent).toContain('un exmiembro 2');
  click(element, 'register-payment');
  TestBed.inject(ApplicationRef).tick();
  await refresh(fixture);
  const select = document.querySelector<HTMLSelectElement>('[data-testid="payment-from"]')!;
  expect(
    Array.from(select.options)
      .filter(({ value }) => value.startsWith('former-'))
      .map(({ value, textContent }) => [value, textContent?.trim()]),
  ).toEqual([
    ['former-a', 'un exmiembro 1'],
    ['former-c', 'un exmiembro 3'],
  ]);
});

it('shouldShowTheLocalCalendarDayOfAnEveningPayment', async () => {
  const DateTimeFormat = Intl.DateTimeFormat;
  const formatter = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (
    locales?: Intl.LocalesArgument,
    options?: Intl.DateTimeFormatOptions,
  ) {
    return new DateTimeFormat(locales, { timeZone: 'America/Bogota', ...options });
  });
  try {
    const { fixture, http, element } = setUp();
    http
      .expectOne(`${URL}/settlements`)
      .flush(envelope([{ ...PAYMENT, createdAt: '2026-11-12T02:00:00Z' }]));
    await refresh(fixture);
    expect(element.textContent).toContain('11 nov 2026');
  } finally {
    formatter.mockRestore();
  }
});

it('shouldOfferCancelAndRejectOnlyWhenAllowedAndAskBeforeSending', async () => {
  const { fixture, http, element } = setUp();
  http
    .expectOne(`${URL}/settlements`)
    .flush(
      envelope([
        PAYMENT,
        { ...PAYMENT, id: 'set_cancel', canCancel: true },
        { ...PAYMENT, id: 'set_reject', canReject: true },
      ]),
    );
  await refresh(fixture);
  for (const [action, label, title, status] of [
    ['cancel', 'Cancelar', 'Cancelar pago', 'CANCELLED'],
    ['reject', 'Rechazar', 'Rechazar pago', 'REJECTED'],
  ] as const) {
    const buttons = element.querySelectorAll(`[data-testid="${action}-payment"]`);
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.textContent?.trim()).toBe(label);
    click(element, `${action}-payment`);
    TestBed.inject(ApplicationRef).tick();
    expect(document.querySelector('mat-dialog-container h2')?.textContent?.trim()).toBe(title);
    expect(
      document.querySelector('mat-dialog-container [data-testid="cancel"]')?.textContent?.trim(),
    ).toBe('Volver');
    const url = `${URL}/settlements/set_${action}/${action}`;
    http.expectNone(url);
    click(document, 'confirm');
    const request = http.expectOne(url);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toBeNull();
    expect(request.request.headers.get('If-Match')).toBe('1');
    expect(request.request.headers.has('Idempotency-Key')).toBe(true);
    request.flush(envelope({ ...PAYMENT, id: `set_${action}`, status, resourceVersion: 2 }));
    await vi.waitFor(() => flushSuggestions(http));
    await refresh(fixture);
    await vi.waitFor(() => expect(document.querySelector('mat-dialog-container')).toBeNull());
  }
});

it('shouldShowCancelledAndRejectedPaymentsWithoutActions', async () => {
  const { fixture, http, element } = setUp();
  http.expectOne(`${URL}/settlements`).flush(
    envelope([
      { ...PAYMENT, status: 'CANCELLED' },
      { ...PAYMENT, id: 'set_2', status: 'REJECTED' },
    ]),
  );
  await refresh(fixture);
  expect(element.textContent).toContain('Cancelado');
  expect(element.textContent).toContain('Rechazado');
  expect(element.querySelector('mat-card-actions')).toBeNull();
});

it.each([
  ['cancel', 'STALE_VERSION', 'canCancel', 'El pago o los balances cambiaron.', true],
  ['reject', 'INVALID_SETTLEMENT_STATE', 'canReject', 'El pago ya no está pendiente.', true],
  ['reject', 'GROUP_ARCHIVED', 'canReject', 'El grupo está archivado.', false],
] as const)(
  'should reload history after %s fails with %s',
  async (action, code, permission, message, closes) => {
    const { fixture, http, element } = setUp();
    http.expectOne(`${URL}/settlements`).flush(envelope([{ ...PAYMENT, [permission]: true }]));
    await refresh(fixture);
    click(element, `${action}-payment`);
    TestBed.inject(ApplicationRef).tick();
    click(document, 'confirm');
    http
      .expectOne(`${URL}/settlements/set_1/${action}`)
      .flush({ error: { code } }, { status: 409, statusText: 'Conflict' });
    await vi.waitFor(() => {
      http.expectOne(`${URL}/settlements`).flush(envelope([{ ...PAYMENT, status: 'REJECTED' }]));
      flushParticipants(http);
    });
    await refresh(fixture);
    expect(element.textContent).toContain('Rechazado');
    expect(element.textContent).not.toContain('Pendiente');
    if (closes) {
      await vi.waitFor(() => expect(document.querySelector('mat-dialog-container')).toBeNull());
      expect(element.querySelector('[role="alert"]')?.textContent).toContain(message);
    } else {
      expect(document.querySelector('mat-dialog-content [role="alert"]')?.textContent).toContain(
        message,
      );
      expect(element.querySelector('[role="alert"]')).toBeNull();
    }
  },
);

it('shouldMarkVoidedPaymentsAndTheirReversal', async () => {
  const { fixture, http, element } = setUp();
  http.expectOne(`${URL}/settlements`).flush(
    envelope([
      { ...PAYMENT, id: 'set_1', status: 'CONFIRMED', reversedById: 'set_2' },
      { ...PAYMENT, id: 'set_2', status: 'CONFIRMED', reversesId: 'set_1' },
    ]),
  );
  await refresh(fixture);

  expect(element.textContent).toContain('Anulado');
  expect(element.textContent).toContain('Anulación');
  expect(element.querySelector('[data-testid="void-payment"]')).toBeNull();
});

it('shouldSuggestTheAmountThatSettlesAndKeepWhatIsTyped', async () => {
  TestBed.configureTestingModule({
    imports: [SettlementListComponent],
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(SettlementListComponent);
  fixture.componentRef.setInput('group', GROUP);
  fixture.componentRef.setInput('actorId', 'debtor');
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  http.expectOne(`${URL}/settlement-suggestions`).flush(
    envelope({
      currency: 'COP',
      suggestions: [{ fromUser: 'debtor', toUser: 'creditor', amount: '75' }],
    }),
  );
  http.expectOne(`${URL}/balances`).flush(envelope({ members: [] }));
  http.expectOne(`${URL}/members`).flush(
    envelope([
      { userId: 'debtor', displayName: 'Ana' },
      { userId: 'creditor', displayName: 'Juan' },
    ]),
  );
  http.expectOne(`${URL}/settlements`).flush(envelope([]));
  await refresh(fixture);
  click(fixture.nativeElement as HTMLElement, 'register-payment');
  TestBed.inject(ApplicationRef).tick();
  await refresh(fixture);
  const amount = () =>
    document.querySelector<HTMLInputElement>('[data-testid="payment-amount"]')!.value;
  const settle = async () => {
    TestBed.inject(ApplicationRef).tick();
    await fixture.whenStable();
    TestBed.inject(ApplicationRef).tick();
  };

  setField('payment-to', 'creditor', 'change');
  await settle();
  expect(amount()).toBe('75');

  setField('payment-amount', '20');
  await settle();
  expect(amount()).toBe('20');

  click(document, 'use-suggestion');
  await settle();
  expect(amount()).toBe('75');
  click(document, 'close-payment');
});

it.each([
  ['MEMBER', ['creditor']],
  ['OWNER', ['debtor', 'creditor', 'gone']],
] as const)('shouldOfferOnlyAllowedPayersAndRecipientsAs %s', async (role, expectedRecipients) => {
  TestBed.configureTestingModule({
    imports: [SettlementListComponent],
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(SettlementListComponent);
  fixture.componentRef.setInput('group', { ...GROUP, role });
  fixture.componentRef.setInput('actorId', 'creditor');
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  flushParticipants(http, ['debtor', 'creditor', 'gone']);
  http.expectOne(`${URL}/settlements`).flush(envelope([]));
  await refresh(fixture);
  click(fixture.nativeElement as HTMLElement, 'register-payment');
  TestBed.inject(ApplicationRef).tick();
  await refresh(fixture);
  const values = (testId: string) =>
    Array.from(
      document.querySelector<HTMLSelectElement>(`[data-testid="${testId}"]`)!.options,
      ({ value }) => value,
    ).filter(Boolean);

  expect(values('payment-from')).toEqual(['creditor', 'gone']);

  setField('payment-from', 'gone', 'change');
  TestBed.inject(ApplicationRef).tick();
  await refresh(fixture);
  expect(values('payment-to')).toEqual(expectedRecipients);
  click(document, 'close-payment');
});

it('shouldShowThePayerAsFixedTextWhenThereIsNoOtherChoice', async () => {
  const { fixture, http, element } = setUp();
  http.expectOne(`${URL}/settlements`).flush(envelope([]));
  await refresh(fixture);
  click(element, 'register-payment');
  TestBed.inject(ApplicationRef).tick();
  await refresh(fixture);

  expect(document.querySelector('[data-testid="payment-from"]')).toBeNull();
  expect(document.querySelector('[data-testid="payment-payer"]')?.textContent).toBe('Ana');
  click(document, 'close-payment');
});
