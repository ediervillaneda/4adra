import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PendingTasks,
  inject,
  input,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { GroupNotFoundError, GroupsService } from '../../../core/groups/groups.service';
import { CalculationProfile, GroupSummary } from '../../../shared/api';
import { LoadStateComponent } from '../../../shared/load-state.component';
import { TEXTS } from '../../../shared/texts';

/** Pestaña "Reglas" del detalle del grupo: cómo se calculan sus repartos, pagos y redondeo. Solo lectura. */
@Component({
  selector: 'app-group-rules',
  imports: [LoadStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (profile(); as profile) {
      <p class="profile" data-testid="rules-profile">
        {{ texts.rules.profile(profile.name, profile.version) }}
      </p>
      <dl>
        <div data-testid="rules-split">
          <dt>{{ texts.rules.splitTitle }}</dt>
          <dd>{{ texts.rules.split[profile.splitStrategy] }}</dd>
        </div>
        <div data-testid="rules-settlement">
          <dt>{{ texts.rules.settlementTitle }}</dt>
          <dd>{{ texts.rules.settlement[profile.settlementStrategy] }}</dd>
        </div>
        <div data-testid="rules-rounding">
          <dt>{{ texts.rules.roundingTitle }}</dt>
          <dd>{{ texts.rules.rounding[profile.roundingStrategy] }}</dd>
        </div>
      </dl>
    } @else {
      <app-load-state [failed]="failed()" (retry)="load()" />
    }
  `,
  styles: `
    .profile {
      margin: 16px 0 0;
      font: var(--mat-sys-title-medium);
    }
    dl {
      margin: 0;
    }
    dl div {
      padding-block: 10px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
    }
    dt {
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-on-surface-variant);
    }
    dd {
      margin: 4px 0 0;
      font: var(--mat-sys-body-large);
    }
  `,
})
export class GroupRulesComponent implements OnInit {
  readonly group = input.required<GroupSummary>();
  private readonly groupsService = inject(GroupsService);
  private readonly pendingTasks = inject(PendingTasks);
  protected readonly texts = TEXTS;
  protected readonly profile = signal<CalculationProfile | null>(null);

  protected readonly failed = signal(false);

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.failed.set(false);
    void this.pendingTasks.run(async () => {
      try {
        this.profile.set(await this.groupsService.getCalculationProfile(this.group().id));
      } catch (error) {
        if (!(error instanceof HttpErrorResponse || error instanceof GroupNotFoundError)) {
          throw error;
        }
        this.failed.set(true);
      }
    });
  }
}
