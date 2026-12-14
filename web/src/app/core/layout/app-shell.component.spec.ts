import { ToastService } from '../../shared/toast.service';
import { describe, it, expect, beforeEach } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { provideRouter, Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { AppShellComponent } from './app-shell.component';
import { AuthService, SessionState } from '../auth/auth.service';
import { ApiErrorNotifier } from '../http/api-error-notifier';
import { OnlineStatus } from '../network/online-status';
import { CurrentProfileStore } from '../profile/current-profile.store';
import { ANA_PROFILE } from '../profile/profile.fixtures';
import { vi } from 'vitest';

const refreshSession = vi.fn().mockResolvedValue(undefined);

async function render(
  wide: boolean,
  url = '/',
  status: SessionState = {
    status: 'authenticated',
    user: { name: 'Ana', email: 'ana@example.com', image: null },
  },
): Promise<HTMLElement> {
  const session = signal<SessionState>(status);
  TestBed.configureTestingModule({
    imports: [AppShellComponent],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: AuthService, useValue: { session, refreshSession } },
      {
        provide: CurrentProfileStore,
        useValue: {
          profile: signal({ ...ANA_PROFILE, photoUrl: 'https://example.com/ana.png' }),
          load: () => Promise.resolve(),
          clear: () => undefined,
        },
      },
      {
        provide: BreakpointObserver,
        useValue: {
          observe: (): Observable<BreakpointState> => of({ matches: wide, breakpoints: {} }),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(AppShellComponent);
  await TestBed.inject(Router).navigateByUrl(url);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('AppShellComponent', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('shellShouldShowBottomNavBelow840', async () => {
    const element = await render(false);

    expect(element.querySelector('[data-testid="bottom-nav"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="nav-rail"]')).toBeNull();
  });

  it('shellShouldShowSplashWhileSessionIsLoading', async () => {
    const element = await render(false, '/', { status: 'loading' });

    expect(element.querySelector('[data-testid="splash"]')?.textContent).toContain('Cargando');
  });

  it('shellShouldResolveSessionOnStartEvenOnRoutesWithoutGuard', async () => {
    refreshSession.mockClear();
    await render(false, '/privacidad', { status: 'loading' });

    expect(refreshSession).toHaveBeenCalled();
  });

  it('shellShouldUseAppProfilePhotoForAvatar', async () => {
    const element = await render(false);

    expect(element.querySelector<HTMLImageElement>('img.avatar')?.src).toBe(
      'https://example.com/ana.png',
    );
  });

  it('shellShouldRefreshSessionWhenConnectionReturnsWhileUnavailable', async () => {
    refreshSession.mockClear();
    await render(false, '/', { status: 'unavailable' });

    window.dispatchEvent(new Event('online'));
    TestBed.tick();

    expect(refreshSession).toHaveBeenCalled();
  });

  it('shellShouldTakeTheUserHomeFromTheLogo', async () => {
    for (const isWide of [false, true]) {
      TestBed.resetTestingModule();
      const element = await render(isWide);

      const link = element.querySelector('[data-testid="home-link"]');
      expect(link?.getAttribute('href')).toBe('/');
      expect(link?.getAttribute('aria-label')).toBe('Ir a Inicio');
      expect(link?.querySelector('app-brand-logo')).not.toBeNull();
    }
  });

  it('shellShouldShowRailFrom840', async () => {
    const element = await render(true);

    expect(element.querySelector('[data-testid="nav-rail"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="bottom-nav"]')).toBeNull();
  });

  it('shellShouldHideNavigationOnLoginButKeepPrivacyLink', async () => {
    const element = await render(false, '/entrar');

    expect(element.querySelector('[data-testid="bottom-nav"]')).toBeNull();
    expect(element.querySelector('a[href="/privacidad"]')).not.toBeNull();
  });

  it('shellShouldAlwaysShowPrivacyLink', async () => {
    expect((await render(true)).querySelector('a[href="/privacidad"]')).not.toBeNull();
  });

  it('shellShouldShowApiErrorsAsAToast', async () => {
    await render(false);
    const error = vi
      .spyOn(TestBed.inject(ToastService), 'error')
      .mockImplementation(() => undefined);
    const fixture = TestBed.createComponent(AppShellComponent);

    TestBed.inject(ApiErrorNotifier).show('Algo salió mal. Código de referencia: req_9.');
    fixture.detectChanges();
    TestBed.tick();
    await fixture.whenStable();

    expect(error).toHaveBeenCalledWith('Algo salió mal. Código de referencia: req_9.');
    expect(TestBed.inject(ApiErrorNotifier).message()).toBeNull();
  });

  it('shellShouldShowOfflineBannerWhenOffline', async () => {
    await render(false);
    TestBed.inject(OnlineStatus);
    window.dispatchEvent(new Event('offline'));
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Sin conexión. Algunas acciones no están disponibles.',
    );
    window.dispatchEvent(new Event('online'));
  });
});
