/**
 * The shell module: the frame, the signed-in shell, the header's controls and the theme.
 *
 * `@aqar/ui/shell` is the import an application uses; the individual files are not part of the
 * public surface, so a host cannot end up on a different copy of one region.
 */
export { AppShell, shellLabels } from './AppShell';
export type {
  AppShellProps,
  ShellLabels,
  ShellNavGroup,
  ShellNavItem,
  ShellNavSection,
  ShellNotificationsOptions,
  ShellPaletteOptions,
} from './AppShell';
export { ClientName } from './ClientName';
export type { ClientNameProps, ClientSummary } from './ClientName';
export { RecordName, recordHref } from './RecordName';
export type { RecordKind, RecordNameProps, RecordSummary } from './RecordName';
export { ShellCommandPalette, SHELL_PALETTE_ID } from './ShellCommandPalette';
export type { ShellPaletteItem } from './ShellCommandPalette';
export { ShellLocaleSwitch } from './ShellLocaleSwitch';
export { MainLandmarkScope, SignedOutFrame, useInsideMainLandmark } from './SignedOutFrame';
export { ShellNotifications } from './ShellNotifications';
export type { ShellNotificationItem, ShellNotificationSnapshot } from './ShellNotifications';
export { ShellQuickAdd } from './ShellQuickAdd';
export { ShellScope } from './ShellScope';
export { ScopeFields, treePaths } from './ScopeFields';
export type { ScopeNode, ScopeOptions } from './ScopeFields';
export { setScope, useScope } from './scope';
export type { Scope } from './scope';
export { ShellSearchTrigger } from './ShellSearchTrigger';
export { ShellSignOut } from './ShellSignOut';
export { ShellThemeToggle } from './ShellThemeToggle';
export { THEME_CHANGE_EVENT, THEME_COOKIE, THEME_STORAGE_KEY, applyTheme, readTheme, resolveTheme } from './theme';
export { useTheme } from './useTheme';
export { QUICK_ADD_PARAM, REMINDERS_INVALIDATED_EVENT, useWorkspaceHeader } from './useWorkspaceHeader';
export type { ThemeMode } from './theme';
export { ShellBrand, ShellFooter, ShellFrame } from './ShellFrame';
export { DEFAULT_APP_URLS, oneAddressScript } from './apps';
export type { AppSlug } from './apps';
export { APP_TITLE_KEYS, SERVED, SHELL_ROUTES, SIDEBAR_APP_ORDER, shellNavigation } from './nav';
export type { ShellNavigationOptions, ShellRoute, ShellRouteGroup } from './nav';
