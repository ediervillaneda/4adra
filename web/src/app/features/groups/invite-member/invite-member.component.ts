import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, PendingTasks, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { BROWSER_NAVIGATOR } from '../../../core/browser-navigator';
import { GroupsService, InvitationRejectedError } from '../../../core/groups/groups.service';
import { INVITABLE_ROLES, InvitableRole } from '../../../shared/api';
import { TEXTS } from '../../../shared/texts';

/** Invitar a alguien al grupo por su correo (historia #3 de la pieza 2). */
@Component({
  selector: 'app-invite-member',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ texts.groups.inviteTitle }}</h1>
    <form [formGroup]="form" (ngSubmit)="send()">
      <mat-form-field appearance="outline">
        <mat-label>{{ texts.groups.inviteEmail }}</mat-label>
        <input matInput type="email" formControlName="email" required />
      </mat-form-field>
      <mat-form-field appearance="outline">
        <mat-label>{{ texts.groups.inviteRole }}</mat-label>
        <mat-select formControlName="role">
          @for (role of roles; track role) {
            <mat-option [value]="role">{{ texts.groups.roles[role] }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
      @if (rejection(); as message) {
        <p class="rejection" role="alert">{{ message }}</p>
      }
      @if (message(); as message) {
        <p class="sent" role="status">{{ texts.groups.inviteSent }}</p>
        @if (copied()) {
          <p role="status">{{ texts.groups.inviteCopied }}</p>
        }
        @if (copyFailed()) {
          <p class="rejection" role="alert">{{ texts.groups.inviteCopyFailed }}</p>
          <p data-testid="invite-message">{{ message }}</p>
        }
      }
      <div class="actions">
        @if (message(); as message) {
          <button
            mat-stroked-button
            type="button"
            data-testid="copy-invite"
            (click)="copy(message)"
          >
            {{ texts.groups.inviteCopy }}
          </button>
        }
        <button mat-flat-button type="submit" [disabled]="sending()">
          {{ texts.groups.inviteSend }}
        </button>
      </div>
    </form>
  `,
  styles: `
    h1 {
      font: var(--mat-sys-headline-medium);
    }
    form {
      display: flex;
      flex-direction: column;
      max-width: 560px;
    }
    .rejection {
      color: var(--mat-sys-error);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
  `,
})
export class InviteMemberComponent {
  private readonly groups = inject(GroupsService);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly browser = inject(BROWSER_NAVIGATOR);
  private readonly origin = inject(DOCUMENT).location.origin;
  private readonly groupId = inject(ActivatedRoute).snapshot.paramMap.get('groupId') ?? '';
  protected readonly texts = TEXTS;
  protected readonly roles = INVITABLE_ROLES;
  protected readonly sending = signal(false);
  /** Mensaje de la invitación recién creada, listo para copiar. */
  protected readonly message = signal<string | null>(null);
  protected readonly copied = signal(false);
  protected readonly copyFailed = signal(false);
  protected readonly rejection = signal<string | null>(null);

  protected readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    role: new FormControl<InvitableRole>('MEMBER', { nonNullable: true }),
  });

  protected send(): void {
    // PendingTasks: whenStable (y la app) esperan a que termine el envío.
    void this.pendingTasks.run(() => this.sendInvitation());
  }

  protected copy(message: string): void {
    this.copied.set(false);
    this.copyFailed.set(false);
    void this.pendingTasks.run(async () => {
      try {
        await this.browser.clipboard.writeText(message);
        this.copied.set(true);
      } catch {
        this.copyFailed.set(true);
      }
    });
  }

  private async sendInvitation(): Promise<void> {
    const { email, role } = this.form.getRawValue();
    this.sending.set(true);
    this.message.set(null);
    this.copied.set(false);
    this.copyFailed.set(false);
    this.rejection.set(null);
    try {
      await this.groups.inviteMember(this.groupId, { email: email.trim(), role });
      this.message.set(this.texts.groups.inviteMessage(email.trim(), this.origin));
    } catch (error) {
      if (!(error instanceof InvitationRejectedError)) {
        throw error;
      }
      this.rejection.set(error.message);
    } finally {
      this.sending.set(false);
    }
  }
}
