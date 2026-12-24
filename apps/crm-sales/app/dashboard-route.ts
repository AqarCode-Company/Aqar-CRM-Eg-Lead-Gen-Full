import { DEFAULT_APP_URLS } from '@aqar/ui/shell';

/**
 * Where a dashboard tile goes, and whether that is this application or another one.
 *
 * The dashboard's tiles are not all this application's routes: `imports` and `reports` are
 * growth-operations screens, so pushing `/imports` here landed on the not-found page while the
 * legacy dashboard opened the real screen. The split is written once, here, and takes the two
 * effects as arguments instead of reaching for `window` and the router itself - which is what makes
 * it testable without a browser or a Next.js runtime.
 */
// A deployment variable someone types with a trailing slash would otherwise build `//imports`.
export const GROWTH_OPERATIONS = DEFAULT_APP_URLS['growth-operations'].replace(/\/$/, '');

export interface DashboardRouteActions {
  /** Navigate inside this application. */
  push: (path: string) => void;
  /** Leave for another application's deployment. */
  openExternal: (url: string) => void;
}

export function openDashboardRoute(route: string, actions: DashboardRouteActions): void {
  if (route === 'imports' || route === 'reports') {
    actions.openExternal(`${GROWTH_OPERATIONS}/${route}`);
    return;
  }
  actions.push(`/${route}`);
}
