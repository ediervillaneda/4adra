import { ToastService } from '../../../shared/toast.service';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BROWSER_NAVIGATOR } from '../../../core/browser-navigator';
import { InviteMemberComponent } from './invite-member.component';

const INVITATIONS_URL = '/api/v1/groups/grp_casa/members/invitations';
const META = { meta: { requestId: 'req_1' } };

let http: HttpTestingController;
const writeText = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };
const CONTACTS_URL = '/api/v1/groups/grp_casa/members/contacts';
let contacts: { displayName: string; email: string }[] = [];

async function render(): Promise<ComponentFixture<InviteMemberComponent>> {
  TestBed.configureTestingModule({
    imports: [InviteMemberComponent],
    providers: [
      { provide: ToastService, useValue: toast },
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: BROWSER_NAVIGATOR, useValue: { clipboard: { writeText } } },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ groupId: 'grp_casa' }) } },
      },
    ],
  });
  http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(InviteMemberComponent);
  fixture.detectChanges();
  http.expectOne(CONTACTS_URL).flush({ data: contacts, ...META });
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function typeEmail(fixture: ComponentFixture<InviteMemberComponent>, value: string): void {
  const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
    '[formControlName="email"]',
  )!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

async function openRoleOptions(
  fixture: ComponentFixture<InviteMemberComponent>,
): Promise<HTMLElement[]> {
  (fixture.nativeElement as HTMLElement)
    .querySelector<HTMLElement>('[formControlName="role"] .mat-mdc-select-trigger')!
    .click();
  fixture.detectChanges();
  await fixture.whenStable();
  return Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
}

function submit(fixture: ComponentFixture<InviteMemberComponent>): void {
  (fixture.nativeElement as HTMLElement).querySelector('form')!.dispatchEvent(new Event('submit'));
  fixture.detectChanges();
}

async function settle(fixture: ComponentFixture<InviteMemberComponent>): Promise<HTMLElement> {
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('InviteMemberComponent', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    writeText.mockReset().mockResolvedValue(undefined);
    contacts = [];
    toast.success.mockReset();
    toast.error.mockReset();
  });

  afterEach(() => {
    http.verify();
  });

  it('inviteShouldPostEmailAndRoleAndShowConfirmation', async () => {
    const fixture = await render();

    typeEmail(fixture, '  juan@example.com ');
    const options = await openRoleOptions(fixture);
    expect(options.map((option) => option.textContent?.trim())).toEqual([
      'Administrador',
      'Miembro',
      'Solo lectura',
    ]);
    options[2]!.click();
    fixture.detectChanges();
    submit(fixture);

    const request = http.expectOne(INVITATIONS_URL);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ email: 'juan@example.com', role: 'READ_ONLY' });
    request.flush(
      {
        data: {
          invitationId: 'inv_1',
          groupId: 'grp_casa',
          email: 'juan@example.com',
          role: 'READ_ONLY',
          status: 'PENDING',
          expiresAt: '2026-11-19T15:00:00.000Z',
        },
        ...META,
      },
      { status: 201, statusText: 'Created' },
    );
    await settle(fixture);

    expect(toast.success).toHaveBeenCalledWith(
      'Invitación creada. juan@example.com la verá en Inicio.',
    );
  });

  it('inviteShouldExplainWhyWhenEmailIsNotAllowedOrAlreadyMember', async () => {
    const fixture = await render();
    const rejections = [
      {
        status: 422,
        code: 'EMAIL_NOT_ALLOWED',
        expected: 'Ese correo no está en la lista de acceso de 4adra.',
      },
      {
        status: 409,
        code: 'MEMBER_ALREADY_ACTIVE',
        expected: 'Esa persona ya es miembro del grupo.',
      },
      { status: 409, code: 'GROUP_ARCHIVED', expected: 'El grupo está archivado.' },
    ];

    for (const { status, code, expected } of rejections) {
      typeEmail(fixture, 'eva@example.com');
      submit(fixture);
      http
        .expectOne(INVITATIONS_URL)
        .flush(
          { error: { code, message: 'mensaje del servidor' }, ...META },
          { status, statusText: 'Error' },
        );
      const element = await settle(fixture);

      expect(toast.error).toHaveBeenLastCalledWith(expected);
      expect(element.textContent).not.toContain('Copiar invitación');
    }
  });

  async function createInvitation(): Promise<ComponentFixture<InviteMemberComponent>> {
    const fixture = await render();
    typeEmail(fixture, 'juan@example.com');
    submit(fixture);
    http
      .expectOne(INVITATIONS_URL)
      .flush({ data: {}, ...META }, { status: 201, statusText: 'Created' });
    await settle(fixture);
    return fixture;
  }

  function clickCopy(fixture: ComponentFixture<InviteMemberComponent>): void {
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-testid="copy-invite"]')!
      .click();
  }

  it('inviteShouldCopyMessageWithAppUrlAndEmail', async () => {
    const fixture = await createInvitation();

    clickCopy(fixture);
    await settle(fixture);

    expect(writeText).toHaveBeenCalledWith(
      `Te invité a un grupo en 4adra. Entra en ${window.location.origin} con el correo juan@example.com y acepta la invitación en Inicio.`,
    );
    expect(toast.success).toHaveBeenLastCalledWith('Invitación copiada');
  });

  it('inviteShouldShowMessageWhenCopyFails', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    const fixture = await createInvitation();

    clickCopy(fixture);
    const element = await settle(fixture);

    expect(element.textContent).toContain('No se pudo copiar. Copia el mensaje a mano.');
    expect(element.querySelector('[data-testid="invite-message"]')?.textContent).toContain(
      'juan@example.com',
    );
  });

  it('inviteShouldPickSeveralContactsByNameAndInviteEachOne', async () => {
    contacts = [
      { displayName: 'Álvaro', email: 'av@example.com' },
      { displayName: 'Juan', email: 'juan@example.com' },
    ];
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    const input = element.querySelector<HTMLInputElement>('[formControlName="email"]')!;
    const pick = async (query: string): Promise<void> => {
      input.dispatchEvent(new Event('focusin'));
      typeEmail(fixture, query);
      await fixture.whenStable();
      document.querySelector<HTMLElement>('mat-option')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
    };

    await pick('alva');
    expect(element.textContent).toContain('Invitar a Álvaro');
    await pick('juan');
    expect(element.textContent).toContain('Invitar a 2 personas');
    expect(input.value).toBe('');

    submit(fixture);
    const first = http.expectOne(INVITATIONS_URL);
    expect(first.request.body).toEqual({ email: 'av@example.com', role: 'MEMBER' });
    first.flush({ data: {}, ...META }, { status: 201, statusText: 'Created' });
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve));
    const second = http.expectOne(INVITATIONS_URL);
    second.flush(
      { error: { code: 'MEMBER_ALREADY_ACTIVE', message: 'x' }, ...META },
      { status: 409, statusText: 'Conflict' },
    );
    await settle(fixture);

    expect(toast.error).toHaveBeenCalledWith(
      'Invitación creada. Álvaro la verá en Inicio. Juan: Esa persona ya es miembro del grupo.',
    );
    expect(element.querySelectorAll('[data-testid="invitee"]')).toHaveLength(1);
  });

  it('inviteShouldAskForSomeoneWhenNothingValidWasChosen', async () => {
    const fixture = await render();

    typeEmail(fixture, 'ana');
    submit(fixture);
    const element = await settle(fixture);

    expect(element.textContent).toContain('Elige un contacto o escribe un correo válido.');
  });

  it('inviteShouldCloseThePopupOnCancel', async () => {
    const close = vi.fn();
    TestBed.overrideProvider(MatDialogRef, { useValue: { close } });
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: { groupId: 'grp_casa' } });
    const fixture = await render();

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-testid="cancel-invite"]')!
      .click();

    expect(close).toHaveBeenCalled();
  });
});
