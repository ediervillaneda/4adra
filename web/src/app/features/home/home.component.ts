import { HttpErrorResponse } from '@angular/common/http';
import { LoadStateComponent } from '../../shared/load-state.component';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  PendingTasks,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { AuthService } from '../../core/auth/auth.service';
import { CurrentProfileStore } from '../../core/profile/current-profile.store';
import { GroupsService } from '../../core/groups/groups.service';
import {
  InvitationClosedError,
  InvitationsService,
} from '../../core/invitations/invitations.service';
import { ApiErrorNotifier } from '../../core/http/api-error-notifier';
import { GroupSummary, ReceivedInvitation } from '../../shared/api';
import { TEXTS } from '../../shared/texts';

@Component({
  selector: 'app-home',
  imports: [
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatListModule,
    LoadStateComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ greeting() }}</h1>
    @if (invitationsLoadFailed()) {
      <p class="answer-error" role="alert">{{ texts.home.invitationsLoadError }}</p>
      <button
        mat-stroked-button
        type="button"
        data-testid="retry-invitations"
        (click)="retryInvitations()"
      >
        {{ texts.settlements.retry }}
      </button>
    }
    @if (invitations().length > 0) {
      <section data-testid="invitations-section">
        <h2 class="section-title">{{ texts.home.invitationsTitle }}</h2>
        @for (invitation of invitations(); track invitation.invitationId) {
          <mat-card appearance="outlined" class="invitation" data-testid="invitation-item">
            <mat-card-header>
              <mat-card-title>{{ invitation.groupName }}</mat-card-title>
              <mat-card-subtitle>{{
                texts.home.invitedBy(invitation.invitedByName, texts.groups.roles[invitation.role])
              }}</mat-card-subtitle>
            </mat-card-header>
            @if (failedInvitationIds().has(invitation.invitationId)) {
              <mat-card-content>
                <p class="answer-error" role="alert">{{ texts.home.invitationAnswerError }}</p>
              </mat-card-content>
            }
            <mat-card-actions align="end">
              <button
                mat-button
                type="button"
                data-testid="decline-invitation"
                [disabled]="answeringInvitationIds().has(invitation.invitationId)"
                (click)="answer(invitation.invitationId, 'decline')"
              >
                {{ texts.home.declineInvitation }}
              </button>
              <button
                mat-flat-button
                type="button"
                data-testid="accept-invitation"
                [disabled]="answeringInvitationIds().has(invitation.invitationId)"
                (click)="answer(invitation.invitationId, 'accept')"
              >
                {{ texts.home.acceptInvitation }}
              </button>
            </mat-card-actions>
          </mat-card>
        }
      </section>
    }
    @if (groups() === null || groupsFailed()) {
      <app-load-state [failed]="groupsFailed()" (retry)="loadGroups()" />
    }
    @if (groups() !== null) {
      @if (activeGroups().length > 0) {
        <h2 class="section-title">{{ texts.home.groupsTitle }}</h2>
        <mat-nav-list class="app-rows">
          @for (group of activeGroups(); track group.id) {
            <a mat-list-item data-testid="group-item" [routerLink]="['/grupos', group.id]">
              <span matListItemIcon class="monogram" aria-hidden="true">{{
                initialOf(group)
              }}</span>
              <span matListItemTitle>{{ group.name }}</span>
              <span matListItemLine
                >{{ texts.groups.roles[group.role] }} · {{ group.defaultCurrency }}</span
              >
            </a>
          }
        </mat-nav-list>
        <a mat-fab extended class="fab" routerLink="/grupos/nuevo">
          <mat-icon>add</mat-icon>
          {{ texts.home.createGroup }}
        </a>
      } @else {
        <section class="empty">
          @if (archivedGroups().length > 0) {
            <!-- Si todos están archivados, "aparecerán aquí" contradice la sección de abajo. -->
            <h2>{{ texts.home.noActiveGroupsTitle }}</h2>
          } @else {
            <h2>{{ texts.home.emptyGroupsTitle }}</h2>
          }
          <p>{{ texts.home.emptyGroupsBody }}</p>
          <a mat-flat-button routerLink="/grupos/nuevo">{{ texts.home.createGroup }}</a>
        </section>
      }
      @if (archivedGroups().length > 0) {
        <!-- Plegada por defecto: los archivados son de solo lectura y no estorban en Inicio. -->
        <details class="archived" data-testid="archived-section">
          <summary class="section-title">
            {{ texts.home.archivedTitle }} ({{ archivedGroups().length }})
          </summary>
          <mat-nav-list class="app-rows">
            @for (group of archivedGroups(); track group.id) {
              <a
                mat-list-item
                data-testid="archived-group-item"
                [routerLink]="['/grupos', group.id]"
              >
                <span matListItemIcon class="monogram archived-monogram" aria-hidden="true">{{
                  initialOf(group)
                }}</span>
                <span matListItemTitle>{{ group.name }}</span>
                <span matListItemLine
                  >{{ texts.groups.roles[group.role] }} · {{ group.defaultCurrency }}</span
                >
              </a>
            }
          </mat-nav-list>
        </details>
      }
    }
  `,
  styles: `
    h1 {
      font: var(--mat-sys-headline-medium);
    }
    .invitation {
      margin-bottom: 12px;
      background: var(--app-brand-soft);
      border-color: transparent;
    }
    /* La esquina recta repite la cuadrícula del logo. */
    .monogram {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border-radius: 12px 0 12px 12px;
      background: var(--app-brand-soft);
      color: var(--mat-sys-on-surface);
      font: var(--mat-sys-title-large);
      font-weight: 700;
    }
    .archived-monogram {
      background: var(--mat-sys-surface-container-highest);
    }
    .answer-error {
      color: var(--mat-sys-error);
    }
    .section-title {
      font: var(--mat-sys-title-medium);
    }
    .archived {
      margin-top: 24px;
    }
    .archived summary {
      cursor: pointer;
    }
    .empty {
      padding: 32px 16px;
      text-align: center;
      border: 1px dashed var(--mat-sys-outline-variant);
      border-radius: 16px;
    }
    .empty h2 {
      font: var(--mat-sys-title-large);
    }
    .empty p {
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class HomeComponent implements OnInit {
  private readonly session = inject(AuthService).session;
  private readonly currentProfile = inject(CurrentProfileStore);
  private readonly groupsService = inject(GroupsService);
  private readonly invitationsService = inject(InvitationsService);
  private readonly errorNotifier = inject(ApiErrorNotifier);
  protected readonly texts = TEXTS;
  /** null mientras carga: así no parpadea el estado vacío. */
  protected readonly groups = signal<GroupSummary[] | null>(null);
  protected readonly groupsFailed = signal(false);
  protected readonly activeGroups = computed(() =>
    (this.groups() ?? []).filter((group) => group.status === 'ACTIVE'),
  );
  protected readonly archivedGroups = computed(() =>
    (this.groups() ?? []).filter((group) => group.status === 'ARCHIVED'),
  );
  protected readonly invitations = signal<ReceivedInvitation[]>([]);
  protected readonly invitationsLoadFailed = signal(false);
  /** Invitaciones con una respuesta en curso: sus botones quedan deshabilitados. */
  protected readonly answeringInvitationIds = signal<ReadonlySet<string>>(new Set());
  /** Invitaciones cuya última respuesta falló: su tarjeta muestra el error. */
  protected readonly failedInvitationIds = signal<ReadonlySet<string>>(new Set());
  private readonly pendingTasks = inject(PendingTasks);
  protected readonly greeting = computed(() => {
    const state = this.session();
    const name =
      this.currentProfile.profile()?.displayName ??
      (state.status === 'authenticated' ? state.user.name : '');
    // Solo el primer nombre del que está en Mi perfil (o el de Google mientras carga).
    return TEXTS.home.greeting(name.trim().split(/\s+/)[0]);
  });

  ngOnInit(): void {
    void this.currentProfile.load();
    void this.loadGroups();
    // PendingTasks: whenStable (y la app) esperan a que lleguen las invitaciones.
    void this.pendingTasks.run(() => this.loadInvitations());
  }

  protected initialOf(group: GroupSummary): string {
    // Por puntos de código: un nombre que empieza con emoji no queda partido.
    return (Array.from(group.name.trim())[0] ?? '').toLocaleUpperCase('es');
  }

  protected answer(invitationId: string, answer: 'accept' | 'decline'): void {
    if (this.answeringInvitationIds().has(invitationId)) {
      return;
    }
    // PendingTasks: whenStable (y la app) esperan la respuesta y la recarga de grupos.
    void this.pendingTasks.run(() => this.sendAnswer(invitationId, answer));
  }

  private async sendAnswer(invitationId: string, answer: 'accept' | 'decline'): Promise<void> {
    this.answeringInvitationIds.update((ids) => withId(ids, invitationId));
    this.failedInvitationIds.update((ids) => withoutId(ids, invitationId));
    try {
      await (answer === 'accept'
        ? this.invitationsService.accept(invitationId)
        : this.invitationsService.decline(invitationId));
    } catch (error) {
      if (!(error instanceof InvitationClosedError)) {
        this.failedInvitationIds.update((ids) => withId(ids, invitationId));
        return;
      }
      // Ya no se puede responder: se quita la tarjeta y el banner explica por qué.
      this.errorNotifier.show(error.message);
    } finally {
      this.answeringInvitationIds.update((ids) => withoutId(ids, invitationId));
    }
    this.invitations.update((invitations) =>
      invitations.filter((invitation) => invitation.invitationId !== invitationId),
    );
    if (answer === 'accept') {
      await this.loadGroups();
    }
  }

  protected retryInvitations(): void {
    this.invitationsLoadFailed.set(false);
    void this.pendingTasks.run(() => this.loadInvitations());
  }

  private async loadInvitations(): Promise<void> {
    try {
      this.invitations.set(await this.invitationsService.listMyInvitations());
    } catch {
      this.invitationsLoadFailed.set(true);
    }
  }

  protected async loadGroups(): Promise<void> {
    this.groupsFailed.set(false);
    try {
      this.groups.set(await this.groupsService.listGroups());
    } catch (error) {
      if (!(error instanceof HttpErrorResponse)) {
        throw error;
      }
      this.groupsFailed.set(true);
    }
  }
}

function withId(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  return new Set(ids).add(id);
}

function withoutId(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(ids);
  next.delete(id);
  return next;
}
