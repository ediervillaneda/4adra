import { ChangeDetectionStrategy, Component, PendingTasks, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import {
  GroupArchivedError,
  GroupEditDeniedError,
  GroupNotFoundError,
  GroupValidationError,
  GroupsService,
} from '../../../core/groups/groups.service';
import { canEditGroup } from '../../../core/groups/group-permissions';
import { GroupSummary } from '../../../shared/api';
import { ToastService } from '../../../shared/toast.service';
import { TEXTS } from '../../../shared/texts';
import { LoadStateComponent } from '../../../shared/load-state.component';
import { SHEET_STYLES } from '../../../shared/sheet';

type EditState =
  | { status: 'loading' }
  | { status: 'form'; group: GroupSummary }
  | { status: 'denied' }
  /** En el popup, quien no edita solo tiene las acciones (salir). */
  | { status: 'options'; group: GroupSummary }
  | { status: 'archived' }
  | { status: 'notFound' }
  | { status: 'error' };

/** Acción elegida en el popup; el detalle del grupo pide la confirmación y la ejecuta. */
export type GroupOption = 'leave' | 'archive';

type EditableField = 'name' | 'description';

/** Owner y Administrator editan el nombre y la descripción del grupo (historia #9 de la pieza 2). */
@Component({
  selector: 'app-edit-group',
  imports: [LoadStateComponent, ReactiveFormsModule, RouterLink, MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="sheet-header">
      <h1>
        {{ title() }}
      </h1>
      @if (dialogRef) {
        <button
          mat-icon-button
          type="button"
          data-testid="close-group"
          [attr.aria-label]="texts.groups.cancel"
          (click)="dialogRef.close()"
        >
          <mat-icon>close</mat-icon>
        </button>
      } @else {
        <a
          mat-icon-button
          [routerLink]="['/grupos', groupId]"
          [attr.aria-label]="texts.groups.cancel"
        >
          <mat-icon>close</mat-icon>
        </a>
      }
    </header>
    @switch (state().status) {
      @case ('loading') {
        <p>{{ texts.loading }}</p>
      }
      @case ('form') {
        <form [formGroup]="form" (ngSubmit)="save()">
          <label class="field">
            <span class="label">{{ texts.groups.name }}</span>
            <input formControlName="name" maxlength="120" required />
          </label>
          @if (errorFor('name'); as error) {
            <p class="error" role="alert">{{ error }}</p>
          }
          <label class="field">
            <span class="label">{{ texts.groups.description }}</span>
            <textarea formControlName="description" maxlength="500" rows="3"></textarea>
          </label>
          @if (errorFor('description'); as error) {
            <p class="error" role="alert">{{ error }}</p>
          }
          <p class="hint" data-testid="group-currency">
            {{ texts.groups.defaultCurrency }}: {{ currency() }}.
            {{ texts.groups.currencyIsFixed }}
          </p>
          <button
            mat-flat-button
            class="save"
            type="submit"
            data-testid="save-group"
            [disabled]="saving()"
          >
            {{ texts.groups.saveChanges }}
          </button>
        </form>
      }
      @case ('denied') {
        <p>{{ texts.groups.editDenied }}</p>
      }
      @case ('archived') {
        <p>{{ texts.groups.editArchived }}</p>
      }
      @case ('notFound') {
        <a mat-flat-button routerLink="/">{{ texts.groups.backHome }}</a>
      }
      @case ('error') {
        <!-- El código de referencia lo muestra el banner global (authErrorInterceptor). -->
        <app-load-state [failed]="true" (retry)="retry()" />
      }
    }
    @if (actionsGroup(); as group) {
      <div class="group-actions">
        <button
          mat-button
          class="danger"
          type="button"
          data-testid="leave-group"
          (click)="dialogRef?.close('leave')"
        >
          {{ texts.groups.leaveGroup }}
        </button>
        @if (group.role === 'OWNER') {
          <button
            mat-button
            class="danger"
            type="button"
            data-testid="archive-group"
            (click)="dialogRef?.close('archive')"
          >
            {{ texts.groups.archiveGroup }}
          </button>
        }
      </div>
    }
  `,
  styles: [
    SHEET_STYLES,
    `
      .group-actions {
        display: flex;
        justify-content: center;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 16px;
      }
    `,
  ],
  host: { '[class.in-dialog]': 'dialogRef !== null' },
})
export class EditGroupComponent {
  private readonly groups = inject(GroupsService);
  private readonly router = inject(Router);
  private readonly pendingTasks = inject(PendingTasks);
  /** Presente cuando se abre como popup desde el detalle del grupo. */
  private readonly toast = inject(ToastService);
  protected readonly dialogRef = inject<MatDialogRef<EditGroupComponent, GroupOption>>(
    MatDialogRef,
    {
      optional: true,
    },
  );
  protected readonly groupId =
    inject<{ groupId: string } | null>(MAT_DIALOG_DATA, { optional: true })?.groupId ??
    inject(ActivatedRoute).snapshot.paramMap.get('groupId') ??
    '';
  protected readonly texts = TEXTS;
  protected readonly state = signal<EditState>({ status: 'loading' });
  protected readonly saving = signal(false);
  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    description: new FormControl('', { nonNullable: true }),
  });

  constructor() {
    // PendingTasks: la app (y las pruebas, con whenStable) no se dan por estables hasta que cargue.
    void this.pendingTasks.run(() => this.load());
  }

  protected title(): string {
    switch (this.state().status) {
      case 'notFound':
        return TEXTS.groups.notFoundTitle;
      case 'options':
        return TEXTS.groups.optionsTitle;
      default:
        return TEXTS.groups.editTitle;
    }
  }

  /** Salir y archivar solo se ofrecen en el popup, donde el detalle del grupo los ejecuta. */
  protected actionsGroup(): GroupSummary | null {
    const state = this.state();
    const active = state.status === 'form' || state.status === 'options';
    return this.dialogRef && active ? state.group : null;
  }

  protected currency(): string {
    const state = this.state();
    return state.status === 'form' ? state.group.defaultCurrency : '';
  }

  protected errorFor(field: EditableField): string | null {
    const errors = this.form.controls[field].errors;
    if (!errors) {
      return null;
    }
    if (typeof errors['server'] === 'string') {
      return errors['server'];
    }
    return errors['required']
      ? TEXTS.groups.errors['required']
      : TEXTS.groups.errors['length_1_to_120'];
  }

  protected save(): void {
    const { name, description } = this.form.getRawValue();
    // Un nombre de solo espacios cuenta como vacío: no se envía nada que el backend va a rechazar.
    if (name.trim() === '') {
      this.form.controls.name.setErrors({ required: true });
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    void this.pendingTasks.run(async () => {
      try {
        await this.groups.updateGroup(this.groupId, {
          name: name.trim(),
          description: description.trim() === '' ? null : description.trim(),
        });
        this.toast.success(TEXTS.groups.saved);
        if (this.dialogRef) {
          this.dialogRef.close();
        } else {
          await this.router.navigate(['/grupos', this.groupId]);
        }
      } catch (error) {
        // Mientras editabas, te degradaron (403) o te removieron (404): el formulario ya no aplica.
        if (error instanceof GroupEditDeniedError) {
          this.state.set({ status: 'denied' });
        } else if (error instanceof GroupArchivedError) {
          // Otro miembro lo archivó mientras editabas.
          this.state.set({ status: 'archived' });
        } else if (error instanceof GroupNotFoundError) {
          this.state.set({ status: 'notFound' });
        } else if (error instanceof GroupValidationError) {
          for (const [field, message] of Object.entries(error.fieldErrors)) {
            const control = this.form.get(field);
            control?.setErrors({ server: message });
            control?.markAsTouched();
          }
        }
        // Otros errores: el código de referencia lo muestra el banner global (authErrorInterceptor).
      } finally {
        this.saving.set(false);
      }
    });
  }

  protected retry(): void {
    this.state.set({ status: 'loading' });
    void this.pendingTasks.run(() => this.load());
  }

  private async load(): Promise<void> {
    try {
      const group = await this.groups.getGroup(this.groupId);
      // Un grupo archivado es de solo lectura (por ejemplo, al abrir un marcador de esta ruta).
      if (group.status !== 'ACTIVE') {
        this.state.set({ status: 'archived' });
        return;
      }
      if (!canEditGroup(group.role)) {
        this.state.set(this.dialogRef ? { status: 'options', group } : { status: 'denied' });
        return;
      }
      this.form.setValue({ name: group.name, description: group.description ?? '' });
      this.state.set({ status: 'form', group });
    } catch (error) {
      this.state.set({ status: error instanceof GroupNotFoundError ? 'notFound' : 'error' });
    }
  }
}
