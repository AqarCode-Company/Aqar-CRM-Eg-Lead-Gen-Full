import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { DURATION, EASE_OUT, useMotionPrefs } from '../../lib/motion';

/**
 * A tooltip that names a control, on hover and on keyboard focus.
 *
 * It waits once before the first tooltip of a session so it never flickers while the
 * pointer crosses a row of actions, then opens instantly with no animation while the
 * user keeps moving between adjacent controls. It scales from its trigger rather than
 * from centre, and under reduced motion it only fades.
 *
 * The bubble renders in a portal with fixed coordinates, because the cards live inside
 * scrolling columns and a tooltip inside them would be clipped at the column edge.
 *
 * Geometry: the bubble is measured before it is shown, then placed and clamped inside the
 * viewport with an 8px margin. It flips to the other side of the trigger when the side it
 * was asked for has no room, and it wraps rather than running past the screen edge, so a
 * label near the footer, the bottom of a long table or the end of a scrolled row stays
 * whole and readable.
 */

let tooltipSessionActive = false;
let sessionResetTimer: ReturnType<typeof setTimeout> | null = null;

const OPEN_DELAY_MS = 320;
const GAP_PX = 6;
const EDGE_MARGIN_PX = 8;

type TooltipSide = 'top' | 'bottom' | 'right' | 'left';

interface TooltipPosition {
  top: number;
  left: number;
  placement: TooltipSide;
}

/** Place the bubble's top-left corner, clamped to the viewport, flipping when it must. */
export function placeTooltip(
  anchor: { top: number; left: number; right: number; bottom: number; width: number; height: number },
  bubble: { width: number; height: number },
  side: TooltipSide,
  viewport: { width: number; height: number },
): TooltipPosition {
  const margin = EDGE_MARGIN_PX;
  const clamp = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(value, Math.max(min, max)));

  if (side === 'top' || side === 'bottom') {
    const spaceAbove = anchor.top - margin;
    const spaceBelow = viewport.height - anchor.bottom - margin;
    const needed = bubble.height + GAP_PX;
    let placement: 'top' | 'bottom' = side;
    if (placement === 'top' && spaceAbove < needed && spaceBelow >= needed) placement = 'bottom';
    if (placement === 'bottom' && spaceBelow < needed && spaceAbove >= needed) placement = 'top';

    const top =
      placement === 'top' ? anchor.top - GAP_PX - bubble.height : anchor.bottom + GAP_PX;
    const left = anchor.left + anchor.width / 2 - bubble.width / 2;
    return {
      top: clamp(top, margin, viewport.height - bubble.height - margin),
      left: clamp(left, margin, viewport.width - bubble.width - margin),
      placement,
    };
  }

  const spaceRight = viewport.width - anchor.right - margin;
  const spaceLeft = anchor.left - margin;
  const needed = bubble.width + GAP_PX;
  let placement: 'left' | 'right' = side;
  if (placement === 'right' && spaceRight < needed && spaceLeft >= needed) placement = 'left';
  if (placement === 'left' && spaceLeft < needed && spaceRight >= needed) placement = 'right';

  const left = placement === 'right' ? anchor.right + GAP_PX : anchor.left - GAP_PX - bubble.width;
  const top = anchor.top + anchor.height / 2 - bubble.height / 2;
  return {
    top: clamp(top, margin, viewport.height - bubble.height - margin),
    left: clamp(left, margin, viewport.width - bubble.width - margin),
    placement,
  };
}

export function Tooltip({
  label,
  side = 'top',
  children,
}: {
  label: string;
  side?: TooltipSide;
  children: React.ReactNode;
}) {
  const { reduce } = useMotionPrefs();
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const bubbleRef = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const [position, setPosition] = useState<TooltipPosition | null>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearOpenTimer = () => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
  };

  const show = useCallback(() => {
    clearOpenTimer();
    if (sessionResetTimer) {
      clearTimeout(sessionResetTimer);
      sessionResetTimer = null;
    }
    const isFirst = !tooltipSessionActive;
    setInstant(!isFirst);
    openTimer.current = setTimeout(
      () => {
        setOpen(true);
        tooltipSessionActive = true;
      },
      isFirst ? OPEN_DELAY_MS : 0,
    );
  }, []);

  const hide = useCallback(() => {
    clearOpenTimer();
    setOpen(false);
    setPosition(null);
    if (sessionResetTimer) clearTimeout(sessionResetTimer);
    sessionResetTimer = setTimeout(() => {
      tooltipSessionActive = false;
    }, 400);
  }, []);

  // Measure the bubble and the trigger together, then place it. This runs before paint, so
  // the bubble never appears at the wrong spot first.
  useLayoutEffect(() => {
    if (!open) return;
    const anchor = anchorRef.current;
    const bubble = bubbleRef.current;
    if (!anchor || !bubble) return;

    const place = () => {
      const anchorRect = anchor.getBoundingClientRect();
      const bubbleRect = bubble.getBoundingClientRect();
      setPosition(
        placeTooltip(
          {
            top: anchorRect.top,
            left: anchorRect.left,
            right: anchorRect.right,
            bottom: anchorRect.bottom,
            width: anchorRect.width,
            height: anchorRect.height,
          },
          { width: bubbleRect.width, height: bubbleRect.height },
          side,
          { width: window.innerWidth, height: window.innerHeight },
        ),
      );
    };

    place();
  }, [open, side]);

  useEffect(() => {
    if (!open) return;
    // A fixed bubble would drift away from its trigger, so any scroll closes it.
    const onScroll = () => hide();
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open, hide]);

  useEffect(() => () => clearOpenTimer(), []);

  const offset =
    position?.placement === 'top'
      ? { y: 2 }
      : position?.placement === 'bottom'
        ? { y: -2 }
        : position?.placement === 'right'
          ? { x: -2 }
          : { x: 2 };

  // An empty label would open an empty bubble, so it renders the trigger alone.
  if (!label) return <>{children}</>;

  return (
    <span
      ref={anchorRef}
      className="relative inline-flex"
      onPointerEnter={show}
      onPointerLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={(event) => {
        if (event.key === 'Escape') hide();
      }}
    >
      {children}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div
                aria-hidden="true"
                className="pointer-events-none fixed z-[var(--z-tooltip)]"
                style={{
                  top: position?.top ?? 0,
                  left: position?.left ?? 0,
                  visibility: position ? 'visible' : 'hidden',
                }}
              >
                <motion.span
                  ref={bubbleRef}
                  initial={
                    instant || reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94, ...offset }
                  }
                  animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
                  exit={instant || reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, ...offset }}
                  transition={{ duration: instant ? 0 : DURATION.tooltip, ease: EASE_OUT }}
                  style={{
                    transformOrigin:
                      position?.placement === 'top'
                        ? 'bottom center'
                        : position?.placement === 'bottom'
                          ? 'top center'
                          : position?.placement === 'right'
                            ? 'center left'
                            : 'center right',
                  }}
                  className="block max-w-[var(--tooltip-max-inline)] rounded-md border border-[var(--border)] bg-[var(--popover)] px-2 py-1 text-2xs font-medium leading-snug text-[var(--foreground)] break-words shadow-[var(--shadow-popover)]"
                >
                  {label}
                </motion.span>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </span>
  );
}
