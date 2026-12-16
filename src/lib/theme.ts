/**
 * Theme preference. The reference app ships both themes with a toggle in its
 * header, so the app keeps the same contract: `dark` is the default, the choice
 * is remembered, and the class lands on <html> before first paint (see the
 * inline bootstrap in index.html) so switching never flashes the wrong surface.
 */
export type ThemeMode = 'dark' | 'light';

const STORAGE_KEY = 'aqar.theme';

export function readTheme(): ThemeMode {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;
  root.classList.toggle('dark', mode === 'dark');
  root.style.colorScheme = mode;
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* storage may be blocked; the class above still applied */
  }
}
