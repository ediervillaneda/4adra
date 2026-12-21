import { ChangeDetectionStrategy, Component, PendingTasks, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatTabsModule } from '@angular/material/tabs';
import { ExpenseListComponent } from '../../expenses/expense-list/expense-list.component';
import { DeletedExpensesComponent } from '../../expenses/deleted-expenses/deleted-expenses.component';
import { SettlementListComponent } from '../../settlements/settlement-list.component';
import { GroupRulesComponent } from '../group-rules/group-rules.component';
import { BalanceListComponent } from '../../balances/balance-list/balance-list.component';
import { MatDialog } from '@angular/material/dialog';
import { InviteMemberComponent } from '../invite-member/invite-member.component';
import { EditGroupComponent, GroupOption } from '../edit-group/edit-group.component';
import { SHEET_DIALOG } from '../../../shared/sheet';
import { HttpErrorResponse } from '@angular/common/http';
import { BalancesService } from '../../../core/balances/balances.service';
import { formatMoneyWithCode } from '../../../shared/money-format';
import { GroupNotFoundError, GroupsService } from '../../../core/groups/groups.service';
import { GroupMember, GroupSummary } from '../../../shared/api';
import { TEXTS } from '../../../shared/texts';
import { LoadStateComponent } from '../../../shared/load-state.component';
import {
  ShareInviteLinkDialogComponent,
  ShareInviteLinkDialogData,
} from '../share-invite-link/share-invite-link-dialog.component';
import {
  ChangeMemberRoleDialogComponent,
  ChangeMemberRoleDialogData,
} from '../change-member-role/change-member-role-dialog.component';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../../shared/confirm-dialog.component';
import { CurrentProfileStore } from '../../../core/profile/current-profile.store';
import { canEditGroup, canWriteExpenses } from '../../../core/groups/group-permissions';

type DetailState =
  | { status: 'loading' }
  | { status: 'content'; group: GroupSummary; members: GroupMember[] }
  | { status: 'notFound' }
  | { status: 'error' };

/**
 * Detalle de un grupo: sus datos y sus miembros activos (historias #2, #6 a #10 de la pieza 2). Un grupo
 * archivado se muestra de solo lectura, sin ninguna acción.
 */
@Component({
  selector: 'app-group-detail',
  imports: [
    LoadStateComponent,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatListModule,
    MatTabsModule,
    ExpenseListComponent,
    DeletedExpensesComponent,
    BalanceListComponent,
    SettlementListComponent,
    GroupRulesComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (state().status) {
      @case ('loading') {
        <p>{{ texts.loading }}</p>
      }
      @case ('content') {
        @if (content(); as content) {
          <header class="group-header">
            <div class="title-row">
              <div class="title">
                <h1>{{ content.group.name }}</h1>
                @if (!content.group.description && isActive(content.group)) {
                  <a
                    class="edit-group"
                    data-testid="edit-group"
                    [attr.href]="'/grupos/' + content.group.id + '/editar'"
                    (click)="openEdit($event, content.group)"
                    [attr.aria-label]="optionsLabel(content.group)"
                    [attr.title]="optionsLabel(content.group)"
                  >
                    <mat-icon>{{ canEdit(content.group) ? 'edit' : 'settings' }}</mat-icon>
                  </a>
                }
              </div>
              @if (totalExpenses(); as total) {
                <p class="total" data-testid="total-expenses">{{ total }}</p>
              }
            </div>
            @if (content.group.description) {
              <p class="description">
                {{ content.group.description }}
                @if (isActive(content.group)) {
                  <a
                    class="edit-group"
                    data-testid="edit-group"
                    [attr.href]="'/grupos/' + content.group.id + '/editar'"
                    (click)="openEdit($event, content.group)"
                    [attr.aria-label]="optionsLabel(content.group)"
                    [attr.title]="optionsLabel(content.group)"
                  >
                    <mat-icon>{{ canEdit(content.group) ? 'edit' : 'settings' }}</mat-icon>
                  </a>
                }
              </p>
            }
            @if (content.group.status === 'ARCHIVED') {
              <p class="archived-banner" role="status" data-testid="archived-banner">
                <mat-icon>inventory_2</mat-icon>
                {{ texts.groups.archivedBanner }}
              </p>
            }
          </header>
          <mat-tab-group class="group-tabs" animationDuration="0ms" mat-stretch-tabs="false">
            <mat-tab [label]="texts.expenses.tabTitle">
              <!-- Contenido diferido: al volver a la pestaña (p. ej. tras restaurar un gasto) se recarga. -->
              <ng-template matTabContent>
                <app-expense-list
                  [group]="content.group"
                  [members]="content.members"
                  (changed)="refreshTotal()"
                />
              </ng-template>
            </mat-tab>
            <mat-tab [label]="texts.balances.tabTitle">
              <!-- Contenido diferido: cada vez que se abre la pestaña se pide el balance al día. -->
              <ng-template matTabContent>
                <app-balance-list [group]="content.group" />
              </ng-template>
            </mat-tab>
            <mat-tab [label]="texts.settlements.tabTitle">
              <ng-template matTabContent>
                <app-settlement-list
                  [group]="content.group"
                  [actorId]="currentProfile.profile()?.id"
                />
              </ng-template>
            </mat-tab>
            <mat-tab [label]="texts.groups.membersTitle">
              @if (canInvite(content.group)) {
                <a
                  mat-fab
                  extended
                  class="fab fab-center"
                  data-testid="invite-link"
                  [attr.href]="'/grupos/' + content.group.id + '/invitar'"
                  (click)="openInvite($event)"
                  ><mat-icon>add</mat-icon>{{ texts.groups.invite }}</a
                >
                <button
                  mat-stroked-button
                  type="button"
                  data-testid="share-invite-link"
                  (click)="openShareInviteLink(content.group)"
                >
                  {{ texts.groups.shareInviteLink }}
                </button>
              }
              <mat-list class="members">
                @for (member of content.members; track member.userId) {
                  <mat-list-item data-testid="member-item">
                    @if (member.photoUrl) {
                      <img
                        matListItemAvatar
                        [src]="member.photoUrl"
                        alt=""
                        referrerpolicy="no-referrer"
                      />
                    } @else {
                      <mat-icon matListItemIcon>person</mat-icon>
                    }
                    <span matListItemTitle data-testid="member-name">{{ member.displayName }}</span>
                    <span matListItemLine data-testid="member-role">{{
                      texts.groups.roles[member.role]
                    }}</span>
                    @if (canChangeRoles(content.group)) {
                      <button
                        matListItemMeta
                        mat-button
                        type="button"
                        data-testid="change-role"
                        (click)="openChangeRole(content.group, member)"
                      >
                        {{ texts.groups.changeRole }}
                      </button>
                    }
                    @if (canRemove(content.group, member)) {
                      <button
                        matListItemMeta
                        mat-button
                        type="button"
                        data-testid="remove-member"
                        (click)="openRemoveMember(content.group, member)"
                      >
                        {{ texts.groups.removeMember }}
                      </button>
                    }
                  </mat-list-item>
                }
              </mat-list>
            </mat-tab>
            @if (rulesTabVisible) {
              <!-- Solo el engranaje; el nombre "Reglas" queda como etiqueta accesible. -->
              <mat-tab [aria-label]="texts.rules.tabTitle">
                <ng-template mat-tab-label>
                  <mat-icon aria-hidden="true">settings</mat-icon>
                </ng-template>
                <ng-template matTabContent>
                  <app-group-rules [group]="content.group" />
                </ng-template>
              </mat-tab>
            }
            @if (canWriteExpenses(content.group)) {
              <!-- Solo el icono: quien puede escribir gastos puede ver y restaurar los eliminados. -->
              <mat-tab [aria-label]="texts.expenses.deletedTitle">
                <ng-template mat-tab-label>
                  <mat-icon aria-hidden="true">delete</mat-icon>
                </ng-template>
                <ng-template matTabContent>
                  <app-deleted-expenses [groupId]="content.group.id" (restored)="refreshTotal()" />
                </ng-template>
              </mat-tab>
            }
          </mat-tab-group>
        }
      }
      @case ('notFound') {
        <h1>{{ texts.groups.notFoundTitle }}</h1>
        <a mat-flat-button routerLink="/">{{ texts.groups.backHome }}</a>
      }
      @case ('error') {
        <!-- El código de referencia lo muestra el banner global (authErrorInterceptor). -->
        <app-load-state [failed]="true" (retry)="retry()" />
      }
    }
  `,
  styles: `
    /* Llega a los bordes del contenido y continúa en las pestañas. */
    .group-header {
      margin: -16px -16px 0;
      padding: 16px;
      background: var(--app-brand);
      color: var(--app-on-brand);
    }
    h1 {
      font: var(--mat-sys-headline-medium);
      font-weight: 800;
      margin: 0 0 4px;
      overflow-wrap: anywhere;
    }
    /* Nombre y total en la misma línea si caben; si no, el total baja y el nombre usa el ancho. */
    .title-row {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 4px 12px;
    }
    .title-row h1 {
      min-width: 0;
    }
    .total {
      flex-shrink: 0;
      margin: 0;
      font: var(--mat-sys-title-medium);
      white-space: nowrap;
    }
    .description {
      margin: 4px 0;
      color: var(--app-brand-soft-on-brand);
    }
    .title {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
    }
    /* Lápiz en línea con el texto: apagado en reposo, pleno al pasar el cursor o enfocarlo. */
    .edit-group {
      display: inline-flex;
      vertical-align: middle;
      margin-left: 2px;
      padding: 4px;
      border-radius: 50%;
      color: var(--app-on-brand);
      opacity: 0.7;
      transition:
        opacity 120ms,
        background-color 120ms;
    }
    .edit-group mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
    .edit-group:hover,
    .edit-group:focus-visible {
      opacity: 1;
      background-color: rgb(255 255 255 / 16%);
    }
    /* Deja ver la última fila por encima del botón flotante. */
    .members {
      padding-bottom: 80px;
    }
    .section-title {
      font: var(--mat-sys-title-medium);
    }
    .archived-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 12px 16px;
      border-radius: 12px;
      background: var(--mat-sys-surface-container-high);
      color: var(--mat-sys-on-surface);
    }
  `,
})
export class GroupDetailComponent {
  private readonly groupsService = inject(GroupsService);
  private readonly dialog = inject(MatDialog);
  private readonly groupId = inject(ActivatedRoute).snapshot.paramMap.get('groupId') ?? '';
  protected readonly texts = TEXTS;
  /** Oculta mientras no haya nada que cambiar: se muestra con la historia #3 de la Fase 2 (activar un perfil). */
  protected readonly rulesTabVisible = false;
  protected readonly state = signal<DetailState>({ status: 'loading' });
  private readonly pendingTasks = inject(PendingTasks);
  protected readonly currentProfile = inject(CurrentProfileStore);
  private readonly router = inject(Router);
  private readonly balancesService = inject(BalancesService);
  /** null mientras carga o si no se pudo pedir: el encabezado se muestra sin el total. */
  protected readonly totalExpenses = signal<string | null>(null);

  constructor() {
    // PendingTasks: la app (y las pruebas, con whenStable) no se dan por estables hasta que cargue.
    void this.pendingTasks.run(() => this.load());
    // El perfil propio dice cuál es tu fila (sin "Remover"); suele estar cargado por la barra superior.
    void this.pendingTasks.run(() => this.currentProfile.load());
    void this.pendingTasks.run(() => this.loadTotal());
  }

  /** El total lo calcula el backend; aquí solo se le da formato. */
  private async loadTotal(): Promise<void> {
    try {
      const { totalExpenses, currency } = await this.balancesService.getBalances(this.groupId);
      this.totalExpenses.set(
        TEXTS.balances.totalExpenses(formatMoneyWithCode(totalExpenses, currency)),
      );
    } catch (error) {
      // Grupo ajeno o fallo de red: `load()` ya lo explica en la pantalla.
      if (!(error instanceof HttpErrorResponse || error instanceof GroupNotFoundError)) {
        throw error;
      }
    }
  }

  /** Un grupo archivado es de solo lectura: no se ofrece ninguna acción (el backend responde 409). */
  protected isActive(group: GroupSummary): boolean {
    return group.status === 'ACTIVE';
  }

  /** Solo Owner y Administrator ven "Invitar"; el backend vuelve a validar el permiso. */
  protected readonly canWriteExpenses = canWriteExpenses;

  /** Registrar o restaurar un gasto cambia el total del encabezado. */
  protected refreshTotal(): void {
    void this.pendingTasks.run(() => this.loadTotal());
  }

  /** Un clic normal abre el popup; con Ctrl, Cmd o Mayús sigue el enlace. */
  protected openEdit(event: MouseEvent, group: GroupSummary): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    event.preventDefault();
    this.dialog
      .open<EditGroupComponent, { groupId: string }, GroupOption>(EditGroupComponent, {
        ...SHEET_DIALOG,
        // Un toque fuera no debe borrar lo escrito: se cierra con la X.
        disableClose: true,
        data: { groupId: this.groupId },
      })
      .afterClosed()
      .subscribe((option) => {
        if (option === 'leave') {
          this.openLeaveGroup(group);
        } else if (option === 'archive') {
          this.openArchiveGroup(group);
        } else {
          // Se recarga siempre: además de guardar, pudo cambiar tu rol o el estado del grupo.
          void this.pendingTasks.run(() => this.load());
        }
      });
  }

  /** Un clic normal abre el popup; con Ctrl, Cmd o Mayús sigue el enlace. */
  protected openInvite(event: MouseEvent): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    event.preventDefault();
    this.dialog.open(InviteMemberComponent, {
      ...SHEET_DIALOG,
      // Un toque fuera no debe borrar lo escrito: se cierra con Cancelar o la X.
      disableClose: true,
      data: { groupId: this.groupId },
    });
  }

  protected optionsLabel(group: GroupSummary): string {
    return this.canEdit(group) ? TEXTS.groups.editTitle : TEXTS.groups.optionsTitle;
  }

  protected canInvite(group: GroupSummary): boolean {
    return this.isActive(group) && (group.role === 'OWNER' || group.role === 'ADMINISTRATOR');
  }

  protected canEdit(group: GroupSummary): boolean {
    return this.isActive(group) && canEditGroup(group.role);
  }

  /** Solo el Owner cambia roles (matriz en docs/Security.md); el backend vuelve a validarlo. */
  protected canChangeRoles(group: GroupSummary): boolean {
    return this.isActive(group) && group.role === 'OWNER';
  }

  /**
   * Owner remueve a cualquiera; Administrator, solo a Member y ReadOnly; nadie a sí mismo (para eso
   * está salir). Solo decide qué botón se ve: el backend vuelve a validarlo.
   */
  protected canRemove(group: GroupSummary, member: GroupMember): boolean {
    // Sin saber quién mira (perfil aún sin cargar o GET /me fallido), no se ofrece en ninguna fila.
    const viewerId = this.currentProfile.profile()?.id;
    if (!this.isActive(group) || viewerId === undefined || member.userId === viewerId) {
      return false;
    }
    return (
      group.role === 'OWNER' ||
      (group.role === 'ADMINISTRATOR' && (member.role === 'MEMBER' || member.role === 'READ_ONLY'))
    );
  }

  /** Cualquier miembro puede salir; el backend rechaza al único Owner (`LAST_OWNER`). */
  protected openLeaveGroup(group: GroupSummary): void {
    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, true>(ConfirmDialogComponent, {
        data: {
          title: TEXTS.groups.leaveGroupTitle(group.name),
          message: TEXTS.groups.leaveGroupMessage,
          confirmLabel: TEXTS.groups.leaveGroup,
          confirm: async () => {
            await this.groupsService.leaveGroup(group.id);
          },
        },
      })
      .afterClosed()
      .subscribe((left) => {
        if (left === true) {
          void this.pendingTasks.run(() => this.router.navigate(['/']));
        }
      });
  }

  /** Archivar es irreversible desde la app: al confirmar, vuelve a Inicio, donde el grupo pasa a "Archivados". */
  protected openArchiveGroup(group: GroupSummary): void {
    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, true>(ConfirmDialogComponent, {
        data: {
          title: TEXTS.groups.archiveGroupTitle(group.name),
          message: TEXTS.groups.archiveGroupMessage,
          confirmLabel: TEXTS.groups.archiveGroup,
          confirm: async () => {
            await this.groupsService.archiveGroup(group.id);
          },
        },
      })
      .afterClosed()
      .subscribe((archived) => {
        if (archived === true) {
          void this.pendingTasks.run(() => this.router.navigate(['/']));
        }
      });
  }

  protected openRemoveMember(group: GroupSummary, member: GroupMember): void {
    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, true>(ConfirmDialogComponent, {
        data: {
          title: TEXTS.groups.removeMemberTitle(member.displayName),
          message: TEXTS.groups.removeMemberMessage,
          confirmLabel: TEXTS.groups.removeMember,
          confirm: async () => {
            await this.groupsService.removeMember(group.id, member.userId);
          },
        },
      })
      .afterClosed()
      .subscribe((removed) => {
        if (removed === true) {
          void this.pendingTasks.run(() => this.load());
        }
      });
  }

  /** Si hubo cambio, recarga grupo y miembros: si el Owner se degradó, ya no ve sus opciones. */
  protected openChangeRole(group: GroupSummary, member: GroupMember): void {
    this.dialog
      .open<ChangeMemberRoleDialogComponent, ChangeMemberRoleDialogData, GroupMember>(
        ChangeMemberRoleDialogComponent,
        { data: { groupId: group.id, member } },
      )
      .afterClosed()
      .subscribe((changed) => {
        // Cancelar, Escape o clic fuera cierran sin miembro: no hay nada que recargar.
        if (changed?.userId !== undefined) {
          void this.pendingTasks.run(() => this.load());
        }
      });
  }

  protected openShareInviteLink(group: GroupSummary): void {
    this.dialog.open<ShareInviteLinkDialogComponent, ShareInviteLinkDialogData>(
      ShareInviteLinkDialogComponent,
      { data: { groupId: group.id, groupName: group.name } },
    );
  }

  protected content(): Extract<DetailState, { status: 'content' }> | null {
    const state = this.state();
    return state.status === 'content' ? state : null;
  }

  protected retry(): void {
    this.state.set({ status: 'loading' });
    void this.pendingTasks.run(() => this.load());
  }

  private async load(): Promise<void> {
    try {
      const [group, members] = await Promise.all([
        this.groupsService.getGroup(this.groupId),
        this.groupsService.listMembers(this.groupId),
      ]);
      this.state.set({ status: 'content', group, members });
    } catch (error) {
      this.state.set({ status: error instanceof GroupNotFoundError ? 'notFound' : 'error' });
    }
  }
}
