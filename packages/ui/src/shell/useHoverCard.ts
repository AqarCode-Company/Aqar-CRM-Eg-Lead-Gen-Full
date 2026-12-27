'use client';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent } from 'react';
import { placeTooltip } from '../Tooltip';

const OPEN_DELAY_MS = 320;
/** Long enough to cross the gap between the name and the card. */
const CLOSE_DELAY_MS = 180;
/** Closes the card that is showing, so two never overlap when the reader moves straight to the next name. */
let closeShowing: (() => void) | null = null;

/**
 * The behaviour every summary card behind a name shares (`ClientName`, `RecordName`): it opens after a
 * short pause on hover or at once on keyboard focus, never on touch, stays open while the pointer is on
 * the card, closes on Escape, scroll or leaving the window, and only one is open at a time.
 *
 * `content` is what the card shows; when it changes, the card is placed again for its new size.
 */
export function useHoverCard(content: unknown) {
  const cardId = useId();
  const anchor = useRef<HTMLAnchorElement & HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  const later = useCallback((next: boolean, delay: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), delay);
  }, []);
  const close = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setOpen(false);
  }, []);
  useEffect(() => close, [close]);
  useEffect(() => {
    if (!open) return;
    closeShowing?.();
    closeShowing = close;
    return () => {
      if (closeShowing === close) closeShowing = null;
    };
  }, [open, close]);

  useLayoutEffect(() => {
    if (!open || !anchor.current || !card.current) return;
    const { offsetWidth: width, offsetHeight: height } = card.current;
    setPosition(
      placeTooltip(anchor.current.getBoundingClientRect(), { width, height }, 'bottom', {
        width: window.innerWidth,
        height: window.innerHeight,
      }),
    );
  }, [open, content]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const onScroll = (event: Event) => {
      if (!card.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('blur', close);
    };
  }, [open, close]);

  const trigger = {
    ref: anchor,
    'aria-describedby': open ? cardId : undefined,
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType !== 'touch') later(true, OPEN_DELAY_MS);
    },
    onPointerLeave: () => later(false, CLOSE_DELAY_MS),
    onPointerDown: close,
    onFocus: (event: FocusEvent) => {
      if (event.target.matches(':focus-visible')) later(true, 0);
    },
    onBlur: () => later(false, CLOSE_DELAY_MS),
  };

  const cardProps = {
    ref: card,
    id: cardId,
    role: 'dialog' as const,
    className:
      'crm-stack fixed top-[var(--card-top)] left-[var(--card-left)] z-[var(--z-tooltip)] w-72 max-w-[calc(100vw-var(--space-4))] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--popover)] p-[var(--space-3)] text-start text-xs text-[var(--foreground)] shadow-[var(--shadow-popover)]',
    style: { '--card-top': `${position?.top ?? 0}px`, '--card-left': `${position?.left ?? 0}px` } as CSSProperties,
    onPointerEnter: () => later(true, 0),
    onPointerLeave: () => later(false, CLOSE_DELAY_MS),
    onFocus: () => later(true, 0),
    onBlur: () => later(false, CLOSE_DELAY_MS),
    // The card hangs off a row or a board card, whose own press and drag must not hear it.
    onPointerDown: (event: PointerEvent) => event.stopPropagation(),
    onClick: (event: { stopPropagation: () => void }) => event.stopPropagation(),
  };

  return { open, close, trigger, cardProps };
}
