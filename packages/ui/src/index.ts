/**
 * The shared UI kit.
 *
 * Nothing here reads application data or knows a route: components are presentational and take
 * their content, state and actions from the owning feature. Class strings stay in this package, and
 * the style-layer guard scans it so the design system cannot drift outside the app.
 */
export { AppShell } from './shell/AppShell';
export type { AppShellProps, ShellLabels, ShellNavGroup, ShellNavItem } from './shell/AppShell';
export { shellLabels } from './shell/AppShell';
export { ShellLocaleSwitch } from './shell/ShellLocaleSwitch';
export { ShellBrand, ShellFooter, ShellFrame } from './shell/ShellFrame';
export { PageHeader } from './PageHeader';
export type { PageHeaderBack, PageHeaderProps } from './PageHeader';
export { PageHeaderActions } from './PageHeaderActions';
export type { PageHeaderActionsProps } from './PageHeaderActions';
export { useFocusTrap } from './useFocusTrap';
export { captureRestoreTarget } from './focusRestore';
export { Tooltip, placeTooltip } from './Tooltip';
export { Form } from './Form';
export type { FormProps } from './Form';
export { TabNav } from './TabNav';
export type { TabNavItem } from './TabNav';
export { ToastProvider, useToast } from './ToastContext';
export type { ToastMessage } from './ToastContext';
export { WebsiteLink } from './WebsiteLink';
export {
  DURATION,
  EASE_IN_OUT,
  EASE_OUT,
  SPRING_LIFT,
  enterFrom,
  enterFromReduced,
  laneBody,
  shadowLayer,
  useMotionPrefs,
} from './motion';
export type { MotionPrefs } from './motion';
