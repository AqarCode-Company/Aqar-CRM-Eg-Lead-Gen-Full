/**
 * The shell module: the frame, the signed-in shell, and the two pieces every host needs with it.
 *
 * `@aqar/ui/shell` is the import an application uses; the individual files are not part of the
 * public surface, so a host cannot end up on a different copy of one region.
 */
export { AppShell, shellLabels } from './AppShell';
export type { AppShellProps, ShellLabels, ShellNavGroup, ShellNavItem } from './AppShell';
export { ShellLocaleSwitch } from './ShellLocaleSwitch';
export { ShellBrand, ShellFooter, ShellFrame } from './ShellFrame';
export { DEFAULT_APP_URLS } from './apps';
export type { AppSlug } from './apps';
export { SERVED, SHELL_ROUTES, routeHost, shellNavigation } from './nav';
export type { RouteHost, RouteOwner, ShellNavigationOptions, ShellRoute, ShellRouteGroup } from './nav';
