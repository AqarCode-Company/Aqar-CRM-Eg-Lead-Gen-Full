import { lazy, type ComponentType } from 'react';

/**
 * Route views, loaded in a way that survives a deploy.
 *
 * Every view is a separate chunk with a hashed name. When a deploy replaces those files, a tab that
 * is still open keeps pointing at the old names, and the next navigation fails with "Failed to fetch
 * dynamically imported module". Nothing is wrong with the app: the tab is a version behind.
 *
 * So a failed chunk load reloads the page once, which picks up the current build, and the reload is
 * guarded in sessionStorage so a genuinely broken chunk cannot put the tab in a loop. On the second
 * attempt the view is fetched again rather than thrown at an English error screen.
 */

const GUARD_KEY = 'aqar:chunk-reload';

/** True for the specific failure a deploy causes, not for every error a chunk can throw. */
export function isChunkLoadError(error: unknown): boolean {
  // Browsers throw a real Error, but a bundler's ChunkLoadError arrives as a plain object with a
  // name and a message, so read both shapes rather than stringifying the object to "[object Object]".
  const message =
    error && typeof error === 'object'
      ? `${(error as { name?: unknown }).name ?? ''} ${(error as { message?: unknown }).message ?? ''}`
      : String(error ?? '');
  return (
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Importing a module script failed/i.test(message) ||
    /error loading dynamically imported module/i.test(message) ||
    /Loading chunk \d+ failed/i.test(message) ||
    /ChunkLoadError/i.test(message)
  );
}

/** Reload once per session, and say whether the reload was started. */
export function reloadOnceForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(GUARD_KEY) ?? '0');
    // Two minutes is longer than any reload needs, and short enough that a real fix later still works.
    if (last && Date.now() - last < 120_000) return false;
    sessionStorage.setItem(GUARD_KEY, String(Date.now()));
  } catch {
    // No sessionStorage: reloading is still better than showing a stack trace, but only once per mount.
    return false;
  }
  window.location.reload();
  return true;
}

/** A route view that heals itself when the build underneath it changed. */
export function lazyView<T extends ComponentType<any>>(
  load: () => Promise<{ default: T }>,
  retryDelayMs = 250,
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await load();
    } catch (error) {
      if (!isChunkLoadError(error)) throw error;
      // The reload is the fix. If it already happened in this session, try the import once more in
      // case the new build is now in place, then let the boundary show the Arabic prompt.
      if (reloadOnceForNewVersion()) {
        // The page is going away; resolve with a never-completing promise so nothing renders under it.
        return new Promise<{ default: T }>(() => {});
      }
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      return load();
    }
  });
}
