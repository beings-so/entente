import { useEffect, useState } from 'react';
import type { ThemePreference } from '@/components/arc/user-menu/user-menu';

// Appearance: dark unless the person picks light or the system's, from the account menu.
// The choice lives in this browser. index.html reads the same key before the first paint,
// so the page never flashes the other theme while the app loads.

export type Theme = ThemePreference;

const KEY = 'entente_theme';

export function storedTheme(): Theme {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'system' ? value : 'dark';
  } catch {
    return 'dark';
  }
}

const systemQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

/** Sets Arc's data-theme on <html>: every token follows it. */
export function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && systemQuery().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

/** The person's theme: applied, kept, and followed live while it is the system's. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(storedTheme);
  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      // No storage: the choice holds for this page only.
    }
    if (theme !== 'system') return;
    const query = systemQuery();
    const follow = () => applyTheme('system');
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, [theme]);
  return [theme, setTheme] as const;
}
