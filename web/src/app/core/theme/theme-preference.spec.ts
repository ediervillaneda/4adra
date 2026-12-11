import { TestBed } from '@angular/core/testing';
import { THEME_STORAGE_KEY, ThemePreference } from './theme-preference';

describe('ThemePreference', () => {
  const root = document.documentElement;

  afterEach(() => {
    localStorage.clear();
    delete root.dataset['theme'];
  });

  it('follows the system when nothing was chosen', () => {
    const theme = TestBed.inject(ThemePreference);

    expect(theme.choice()).toBe('system');
    expect(root.dataset['theme']).toBeUndefined();
  });

  it('applies the stored choice when it starts', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    expect(TestBed.inject(ThemePreference).choice()).toBe('dark');
    expect(root.dataset['theme']).toBe('dark');
  });

  it('ignores a stored value it does not know', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia');

    expect(TestBed.inject(ThemePreference).choice()).toBe('system');
  });

  it('remembers a choice and goes back to the system', () => {
    const theme = TestBed.inject(ThemePreference);

    theme.choose('light');
    expect(root.dataset['theme']).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

    theme.choose('system');
    expect(root.dataset['theme']).toBeUndefined();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });
});
