import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  PendingTasks,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  MatAutocompleteModule,
  MatAutocompleteSelectedEvent,
} from '@angular/material/autocomplete';
import { MatChipInputEvent, MatChipsModule } from '@angular/material/chips';
import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { MatButtonModule } from '@angular/material/button';
import { BROWSER_NAVIGATOR } from '../../../core/browser-navigator';
import { GroupsService, InvitationRejectedError } from '../../../core/groups/groups.service';
import { INVITABLE_ROLES, InvitableRole, InviteContact } from '../../../shared/api';
import { ToastService } from '../../../shared/toast.service';
import { TEXTS } from '../../../shared/texts';
import { SHEET_STYLES } from '../../../shared/sheet';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+$/;

/** `local@dominio` con un punto en medio del dominio; por partes, para un costo lineal. */
function isEmail(value: string): boolean {
  return (
    EMAIL_SHAPE.test(value) &&
    value
      .slice(value.indexOf('@') + 1)
      .slice(1, -1)
      .includes('.')
  );
}

function searchable(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();
}

/** Invitar a alguien al grupo por su correo (historia #3 de la pieza 2). */
@Component({
  selector: 'app-invite-member',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatIconModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatChipsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="sheet-header">
      <h1>{{ texts.groups.inviteTitle }}</h1>
      @if (dialogRef) {
        <button
          mat-icon-button
          type="button"
          [attr.aria-label]="texts.groups.cancel"
          (click)="dialogRef.close()"
        >
          <mat-icon>close</mat-icon>
        </button>
      }
    </header>
    <form [formGroup]="form" (ngSubmit)="send()">
      <div class="field">
        <label class="label" for="invite-who">{{ texts.groups.inviteWho }}</label>
        <span class="chosen">
          <mat-chip-grid #chips [attr.aria-label]="texts.groups.inviteWho">
            @for (person of selected(); track person.email) {
              <mat-chip-row data-testid="invitee" (removed)="remove(person.email)">
                {{ person.displayName }}
                <button
                  matChipRemove
                  type="button"
                  [attr.aria-label]="texts.groups.inviteRemove(person.displayName)"
                >
                  <mat-icon>cancel</mat-icon>
                </button>
              </mat-chip-row>
            }
          </mat-chip-grid>
          <input
            #query
            id="invite-who"
            type="text"
            inputmode="email"
            name="email"
            autocomplete="email"
            formControlName="email"
            [matChipInputFor]="chips"
            [matChipInputSeparatorKeyCodes]="separators"
            [matAutocomplete]="suggestions"
            (matChipInputTokenEnd)="addTyped($event)"
          />
        </span>
        <mat-autocomplete #suggestions="matAutocomplete" (optionSelected)="choose($event, query)">
          @for (contact of matches(); track contact.email) {
            <mat-option [value]="contact">
              <span class="who">
                <span>{{ contact.displayName }}</span>
                <span class="label">{{ contact.email }}</span>
              </span>
            </mat-option>
          }
        </mat-autocomplete>
      </div>
      <label class="field">
        <span class="label">{{ texts.groups.inviteRole }}</span>
        <select formControlName="role">
          @for (role of roles; track role) {
            <option [value]="role">{{ texts.groups.roles[role] }}</option>
          }
        </select>
      </label>
      @if (nobody()) {
        <p class="rejection" role="alert">{{ texts.groups.inviteNobody }}</p>
      }
      @if (message(); as message) {
        @if (copyFailed()) {
          <p class="rejection" role="alert">{{ texts.groups.inviteCopyFailed }}</p>
          <p data-testid="invite-message">{{ message }}</p>
        }
      }
      <button mat-flat-button class="save" type="submit" [disabled]="sending()">
        {{ sendLabel() }}
      </button>
      @if (message(); as message) {
        <button mat-stroked-button type="button" data-testid="copy-invite" (click)="copy(message)">
          {{ texts.groups.inviteCopy }}
        </button>
      }
      @if (dialogRef) {
        <button mat-button type="button" data-testid="cancel-invite" (click)="dialogRef.close()">
          {{ dismissLabel() }}
        </button>
      } @else {
        <a mat-button [routerLink]="['/grupos', groupId]">{{ texts.groups.cancel }}</a>
      }
    </form>
  `,
  styles: [
    SHEET_STYLES,
    `
      .rejection {
        color: var(--mat-sys-error);
        margin: 0;
      }
      .who {
        display: flex;
        flex-direction: column;
        line-height: 1.3;
      }
      .label {
        font: var(--mat-sys-label-medium);
        color: var(--mat-sys-on-surface-variant);
      }
      .chosen {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
      .chosen input {
        flex: 1;
        min-width: 10rem;
      }
    `,
  ],
  host: { '[class.in-dialog]': 'dialogRef !== null' },
})
export class InviteMemberComponent {
  private readonly groups = inject(GroupsService);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly toast = inject(ToastService);
  private readonly browser = inject(BROWSER_NAVIGATOR);
  private readonly origin = inject(DOCUMENT).location.origin;
  /** Presente cuando se abre como popup desde el detalle del grupo. */
  protected readonly dialogRef = inject<MatDialogRef<InviteMemberComponent>>(MatDialogRef, {
    optional: true,
  });
  private readonly dialogData = inject<{ groupId: string; skippable?: boolean } | null>(
    MAT_DIALOG_DATA,
    { optional: true },
  );
  protected readonly groupId =
    this.dialogData?.groupId ?? inject(ActivatedRoute).snapshot.paramMap.get('groupId') ?? '';
  protected readonly texts = TEXTS;
  protected readonly roles = INVITABLE_ROLES;
  protected readonly sending = signal(false);
  /** Mensaje para las invitaciones recién creadas, listo para copiar. */
  protected readonly message = signal<string | null>(null);
  protected readonly nobody = signal(false);
  /** Personas elegidas que aún no se han invitado. */
  protected readonly selected = signal<InviteContact[]>([]);
  protected readonly separators = [ENTER, COMMA];
  protected readonly copyFailed = signal(false);

  protected readonly form = new FormGroup({
    /** Lo escrito para buscar un contacto o un correo nuevo. */
    email: new FormControl<string | InviteContact>('', { nonNullable: true }),
    role: new FormControl<InvitableRole>('MEMBER', { nonNullable: true }),
  });

  private readonly contacts = signal<InviteContact[]>([]);
  private readonly typed = toSignal(this.form.controls.email.valueChanges, { initialValue: '' });
  /** Contactos aún no elegidos cuyo nombre o correo contiene lo escrito (sin mayúsculas ni tildes). */
  protected readonly matches = computed(() => {
    const typed = this.typed();
    const query = searchable(typeof typed === 'string' ? typed : '');
    const chosen = new Set(this.selected().map(({ email }) => email));
    return this.contacts().filter(
      (contact) =>
        !chosen.has(contact.email) &&
        searchable(`${contact.displayName} ${contact.email}`).includes(query),
    );
  });
  protected readonly sendLabel = computed(() => {
    const [first, ...rest] = this.selected();
    if (!first) {
      return TEXTS.groups.inviteSend;
    }
    return rest.length === 0
      ? TEXTS.groups.inviteSendTo(first.displayName)
      : TEXTS.groups.inviteSendMany(rest.length + 1);
  });
  protected readonly dismissLabel = computed(() => {
    if (this.message() !== null) {
      return TEXTS.groups.inviteDone;
    }
    return this.dialogData?.skippable ? TEXTS.groups.inviteSkip : TEXTS.groups.cancel;
  });

  constructor() {
    void this.pendingTasks.run(async () => {
      try {
        this.contacts.set(await this.groups.listInviteContacts(this.groupId));
      } catch {
        // Las sugerencias son una ayuda: sin ellas se escribe el correo a mano.
      }
    });
  }

  protected choose(event: MatAutocompleteSelectedEvent, input: HTMLInputElement): void {
    this.add(event.option.value as InviteContact);
    input.value = '';
    this.form.controls.email.setValue('');
  }

  /** Enter o coma sobre un correo completo lo agrega; otro texto se queda para seguir buscando. */
  protected addTyped(event: MatChipInputEvent): void {
    const email = event.value.trim();
    if (isEmail(email)) {
      this.add({ displayName: email, email });
      event.chipInput.clear();
      this.form.controls.email.setValue('');
    }
  }

  protected remove(email: string): void {
    this.selected.update((people) => people.filter((person) => person.email !== email));
  }

  private add(person: InviteContact): void {
    if (!this.selected().some(({ email }) => email === person.email)) {
      this.selected.update((people) => [...people, person]);
    }
  }

  protected send(): void {
    if (this.sending()) {
      return;
    }
    const typed = this.form.controls.email.value;
    const text = typeof typed === 'string' ? typed.trim() : '';
    // Un correo escrito sin pulsar Enter también cuenta.
    if (isEmail(text)) {
      this.add({ displayName: text, email: text });
      this.form.controls.email.setValue('');
    }
    this.message.set(null);
    this.copyFailed.set(false);
    if (this.selected().length === 0 || (text !== '' && !isEmail(text))) {
      this.nobody.set(true);
      return;
    }
    this.nobody.set(false);
    this.sending.set(true);
    // PendingTasks: whenStable (y la app) esperan a que termine el envío.
    void this.pendingTasks.run(() => this.sendInvitations());
  }

  protected copy(message: string): void {
    this.copyFailed.set(false);
    void this.pendingTasks.run(async () => {
      try {
        await this.browser.clipboard.writeText(message);
        this.toast.success(TEXTS.groups.inviteCopied);
      } catch {
        this.copyFailed.set(true);
      }
    });
  }

  /** Una por persona: las rechazadas se quedan elegidas, con su motivo. */
  private async sendInvitations(): Promise<void> {
    const { role } = this.form.getRawValue();
    const people = this.selected();
    const invited: InviteContact[] = [];
    const rejections: string[] = [];
    try {
      for (const person of people) {
        try {
          await this.groups.inviteMember(this.groupId, { email: person.email, role });
          invited.push(person);
          this.remove(person.email);
        } catch (error) {
          if (!(error instanceof InvitationRejectedError)) {
            throw error;
          }
          const reason =
            people.length === 1 ? error.message : `${person.displayName}: ${error.message}`;
          rejections.push(reason);
        }
      }
    } finally {
      const [first, ...rest] = invited;
      if (first) {
        this.message.set(
          rest.length === 0
            ? TEXTS.groups.inviteMessage(first.email, this.origin)
            : TEXTS.groups.inviteMessageMany(this.origin),
        );
      }
      this.sending.set(false);
      this.notify(
        invited.map(({ displayName }) => displayName),
        rejections,
      );
    }
  }

  /** Un solo aviso: el último reemplaza al anterior. */
  private notify(names: string[], rejections: string[]): void {
    const sent = names.length === 0 ? [] : [TEXTS.groups.inviteSent(names)];
    if (rejections.length > 0) {
      this.toast.error([...sent, ...rejections].join(' '));
    } else if (sent[0]) {
      this.toast.success(sent[0]);
    }
  }
}
