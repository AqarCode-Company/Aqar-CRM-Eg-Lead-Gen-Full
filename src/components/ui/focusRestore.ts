/**
 * Decides which element a dialog should hand focus back to when it closes.
 *
 * The trap can mount more than once per open session (a re-render, a remount of the panel, a
 * nested overlay). Capturing "whatever had focus" on every mount loses the real opener: the
 * second capture is a field inside the dialog, and when that field unmounts with the dialog the
 * restore targets a detached node and focus falls to the body. So a capture that lands inside the
 * panel never replaces the opener already recorded.
 */
export function captureRestoreTarget<T>(
  current: T | null,
  active: T | null,
  panelContainsActive: boolean,
): T | null {
  if (!active) return current;
  if (panelContainsActive) return current;
  return active;
}
