import { Injectable, signal } from '@angular/core';

export type ThemeChoice = 'system' | 'light' | 'dark';

export const THEME_STORAGE_KEY = '4adra.theme';

/** Color de la barra del navegador en cada tema; el mismo de `--app-brand` en styles.scss. */
const BAR_COLORS = { light: '#1f4fc4', dark: '#17398f' } as const;

/**
 * Tema claro, oscuro o el del sistema. Se guarda solo en este dispositivo: si el almacenamiento no
 * está disponible, la app sigue al sistema.
 */
@Injectable({ providedIn: 'root' })
export class ThemePreference {
  readonly choice = signal<ThemeChoice>(storedChoice());

  constructor() {
    this.apply(this.choice());
  }

  choose(choice: ThemeChoice): void {
    this.choice.set(choice);
    this.apply(choice);
    try {
      if (choice === 'system') {
        localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        localStorage.setItem(THEME_STORAGE_KEY, choice);
      }
    } catch {
      // Sin almacenamiento: el tema dura lo que dure la pestaña.
    }
  }

  private apply(choice: ThemeChoice): void {
    const root = document.documentElement;
    if (choice === 'system') {
      delete root.dataset['theme'];
    } else {
      root.dataset['theme'] = choice;
    }
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      const own = meta.media.includes('dark') ? 'dark' : 'light';
      meta.content = BAR_COLORS[choice === 'system' ? own : choice];
    }
  }
}

function storedChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}
