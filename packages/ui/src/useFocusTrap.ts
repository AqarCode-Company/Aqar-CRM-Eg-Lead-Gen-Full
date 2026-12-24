import React, { useEffect, useRef } from 'react';
import { captureRestoreTarget } from './focusRestore';

/**
 * Keep the keyboard inside a modal surface while it is open, and give focus back when it
 * closes. Without it, Tab walks into the page behind the overlay and a keyboard user loses
 * the dialog entirely; without the restore, focus lands at the top of the document.
 *
 * Attach the returned ref to the element that should hold focus.
 */
export function useFocusTrap<T extends HTMLElement>(
  open: boolean,
  /** The element that opened the dialog, captured before the panel takes focus. */
  openerRef?: React.MutableRefObject<HTMLElement | null>,
) {
  const panelRef = useRef<T | null>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const active = document.activeElement as HTMLElement | null;
    // Keep the element that opened the dialog, not a field inside it: this effect can run again
    // while the panel is mounted, and capturing the focused field then makes the close restore
    // land on a node that is already unmounted.
    restoreRef.current = captureRestoreTarget(
      restoreRef.current ?? openerRef?.current ?? null,
      active,
      Boolean(panel && active && panel.contains(active)),
    );

    const focusable = (): HTMLElement[] => {
      if (!panel) return [];
      const selector =
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
      return Array.from(panel.querySelectorAll<HTMLElement>(selector)).filter(
        (element) => element.getAttribute('aria-hidden') !== 'true' && element.tabIndex >= 0,
      );
    };

    const firstField = focusable()[0];
    (firstField ?? panel)?.focus();

    const onTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (items.length === 0) {
        event.preventDefault();
        panel?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      // The array is non-empty here, but the index access is checked under strict settings.
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || !panel || panel.contains(target)) return;
      // Tab boundaries alone do not cover script-driven focus changes or focus moved by
      // browser/assistive-technology behavior. A modal must reclaim focus from outside too.
      (focusable()[0] ?? panel).focus();
    };

    document.addEventListener('keydown', onTab);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onTab);
      document.removeEventListener('focusin', onFocusIn);
      const target = restoreRef.current;
      const fallback = document.querySelector<HTMLElement>('[data-focus-return="true"]');
      // A stale node cannot take focus; the shell can name a stand-in with data-focus-return.
      if (target?.isConnected) target.focus?.();
      else fallback?.focus?.();
      restoreRef.current = null;
    };
  }, [open]);

  return panelRef;
}
