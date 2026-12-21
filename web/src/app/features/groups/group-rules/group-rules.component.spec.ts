import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { GroupRulesComponent } from './group-rules.component';
import { GroupSummary } from '../../../shared/api';
import { TEXTS } from '../../../shared/texts';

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

const DEFAULT_PROFILE = {
  id: 'default',
  version: 1,
  name: 'Predeterminado',
  splitStrategy: 'EQUAL',
  balanceStrategy: 'CLASSIC',
  settlementStrategy: 'MINIMUM_TRANSACTIONS',
  currencyStrategy: 'HISTORIC_RATE',
  roundingStrategy: 'HALF_EVEN',
};

function text(element: Element | null): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

function render(): {
  element: HTMLElement;
  http: HttpTestingController;
  detectChanges: () => Promise<void>;
  detectNow: () => void;
} {
  TestBed.configureTestingModule({
    imports: [GroupRulesComponent],
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(GroupRulesComponent);
  fixture.componentRef.setInput('group', CASA);
  fixture.detectChanges();
  return {
    element: fixture.nativeElement,
    http: TestBed.inject(HttpTestingController),
    detectNow: () => {
      fixture.detectChanges();
    },
    detectChanges: async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    },
  };
}

describe('GroupRulesComponent', () => {
  it('shouldShowProfileNameVersionAndTheThreeRulesInPlainSpanish', async () => {
    const { element, http, detectChanges } = render();

    http
      .expectOne('/api/v1/groups/grp_casa/calculation-profile')
      .flush({ data: DEFAULT_PROFILE, meta: { requestId: 'req_1' } });
    await detectChanges();

    expect(text(element.querySelector('[data-testid="rules-profile"]'))).toBe(
      'Predeterminado · versión 1',
    );
    const rule = (testId: string): { title: string; explanation: string } => ({
      title: text(element.querySelector(`[data-testid="${testId}"] dt`)),
      explanation: text(element.querySelector(`[data-testid="${testId}"] dd`)),
    });
    expect(rule('rules-split')).toEqual({
      title: 'Cómo se reparte',
      explanation: 'Por defecto, en partes iguales; cada gasto puede usar otro reparto',
    });
    expect(rule('rules-settlement')).toEqual({
      title: 'Cómo se sugieren los pagos',
      explanation: 'Con las menos transferencias posibles',
    });
    expect(rule('rules-rounding')).toEqual({
      title: 'Cómo se redondea',
      explanation: 'Al par más cercano: si queda justo a la mitad, se redondea al número par',
    });
  });

  it('shouldShowLoadingThenAnErrorWithRetryWhenTheLoadFails', async () => {
    const { element, http, detectChanges } = render();

    expect(text(element.querySelector('[role="status"]'))).toBe(TEXTS.loading);
    http
      .expectOne('/api/v1/groups/grp_casa/calculation-profile')
      .flush(null, { status: 500, statusText: 'Server Error' });
    await detectChanges();

    expect(text(element.querySelector('[role="alert"]'))).toBe(TEXTS.errors.generic);
    expect(element.querySelector('[data-testid="retry"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="rules-profile"]')).toBeNull();
  });

  it('shouldReloadTheRulesWhenRetryIsPressed', async () => {
    const { element, http, detectChanges, detectNow } = render();
    http
      .expectOne('/api/v1/groups/grp_casa/calculation-profile')
      .flush(null, { status: 500, statusText: 'Server Error' });
    await detectChanges();

    element.querySelector<HTMLButtonElement>('[data-testid="retry"]')?.click();
    detectNow();
    expect(text(element.querySelector('[role="status"]'))).toBe(TEXTS.loading);
    http
      .expectOne('/api/v1/groups/grp_casa/calculation-profile')
      .flush({ data: DEFAULT_PROFILE, meta: { requestId: 'req_2' } });
    await detectChanges();

    expect(text(element.querySelector('[data-testid="rules-profile"]'))).toBe(
      'Predeterminado · versión 1',
    );
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });
});
