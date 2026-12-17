import { useEffect, useRef } from 'react';

/**
 * Keep the keyboard inside a modal surface while it is open, and give focus back when it
 * closes. Without it, Tab walks into the page behind the overlay and a keyboard user loses
 * the dialog entirely; without the restore, focus lands at the top of the document.
 *
 * Attach the returned ref to the element that should hold focus.
 */
export function useFocusTrap<T extends HTMLElement>(open: boolean) {
  const panelRef = useRef<T | null>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;

    const focusable = (): HTMLElement[] => {
      if (!panel) return [];
      const selector =
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
      return Array.from(panel.querySelectorAll<HTMLElement>(selector)).filter(
        (element) => element.getAttribute('aria-hidden') !== 'true',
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
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onTab);
    return () => {
      document.removeEventListener('keydown', onTab);
      previouslyFocused?.focus?.();
    };
  }, [open]);

  return panelRef;
}
