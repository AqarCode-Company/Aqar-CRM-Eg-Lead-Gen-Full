/**
 * The theme preference, shared by every host.
 *
 * The product ships both themes and has always defaulted to dark: the legacy `index.html` opens
 * with `<html class="dark">` and its bootstrap removes the class only when the reader has chosen
 * light. This module is that contract, written once, so the seven applications cannot drift into a
 * second one - they were rendering the light palette by default because nothing put the class on
 * the document at all.
 *
 * Two places remember the choice, on purpose:
 *   - `localStorage` for the browser, the key the legacy app and `scripts/a11y/audit.mjs` use;
 *   - a cookie, because a Next.js server component has to render the class into the first paint.
 *     Without it a returning reader who chose light gets a dark flash, which is the one thing the
 *     legacy inline bootstrap existed to prevent.
 */
export type ThemeMode = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'aqar.theme';
export const THEME_COOKIE = 'aqar_theme';

/** The one place the stored value becomes a mode: anything that is not `light` is dark. */
export function resolveTheme(value: string | null | undefined): ThemeMode {
  return value === 'light' ? 'light' : 'dark';
}

/** What the reader chose, for a browser. The document class is the authority once it is set. */
export function readTheme(): ThemeMode {
  try {
    return resolveTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'dark';
  }
}

/** Put the mode on the document and remember it in both places the next paint reads. */
export function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;
  root.classList.toggle('dark', mode === 'dark');
  root.style.colorScheme = mode;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    /* a blocked storage API must not break the control */
  }
  try {
    document.cookie = `${THEME_COOKIE}=${mode}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    /* the class above still applied for this page view */
  }
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

/**
 * The event the document class change announces, so every control showing the mode - the header's
 * switch today - re-renders from the one source of truth instead of keeping a second copy.
 */
export const THEME_CHANGE_EVENT = 'aqar:theme';
