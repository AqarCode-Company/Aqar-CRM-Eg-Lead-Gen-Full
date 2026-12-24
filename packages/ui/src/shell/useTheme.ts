'use client';
import { useCallback, useSyncExternalStore } from 'react';
import { THEME_CHANGE_EVENT, applyTheme, type ThemeMode } from './theme';

/**
 * The theme as React sees it.
 *
 * The document class is the single source of truth, so a toggle in one place cannot leave a second
 * copy of the state behind. `useSyncExternalStore` also gives the server render a stable snapshot -
 * dark, the product default - instead of a hydration mismatch when the cookie says light.
 */
function subscribe(onChange: () => void): () => void {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function themeFromDocument(): ThemeMode {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function serverTheme(initialTheme: ThemeMode): ThemeMode {
  return initialTheme;
}

export function useTheme(initialTheme: ThemeMode = 'dark'): {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggle: () => void;
} {
  // The server snapshot is the theme the request carried in its cookie, not a hard-coded dark: the
  // document class the server renders is that theme, so answering "dark" while the class says light
  // made the toggle's label and icon flip on the first client render.
  const theme = useSyncExternalStore(subscribe, themeFromDocument, () => serverTheme(initialTheme));
  const setTheme = useCallback((mode: ThemeMode) => applyTheme(mode), []);
  const toggle = useCallback(() => {
    applyTheme(themeFromDocument() === 'dark' ? 'light' : 'dark');
  }, []);
  return { theme, setTheme, toggle };
}
