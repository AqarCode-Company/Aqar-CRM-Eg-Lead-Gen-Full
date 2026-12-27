import React, {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { DURATION, EASE_OUT, useMotionPrefs } from './motion';

let tooltipSessionActive = false;
/** Closes the tooltip that is showing, so two are never on screen at once. */
let closeCurrent: (() => void) | null = null;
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

interface TooltipRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface TooltipSize {
  width: number;
  height: number;
}

interface TooltipViewport {
  width: number;
  height: number;
  offsetLeft?: number;
  offsetTop?: number;
}

/**
 * Pure placement helper shared by the component and its geometry tests.
 * It prefers the requested side, flips when the opposite side has more room,
 * and clamps the cross-axis coordinate to the viewport gutter.
 */
export function placeTooltip(
  anchor: TooltipRect,
  bubble: TooltipSize,
  side: TooltipSide,
  viewport: TooltipViewport,
): TooltipPosition {
  const margin = EDGE_MARGIN_PX;
  const minLeft = viewport.offsetLeft ?? 0;
  const minTop = viewport.offsetTop ?? 0;
  const maxRight = minLeft + viewport.width;
  const maxBottom = minTop + viewport.height;
  const clamp = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(value, Math.max(min, max)));

  if (side === 'top' || side === 'bottom') {
    const spaceAbove = Math.max(0, anchor.top - minTop - margin - GAP_PX);
    const spaceBelow = Math.max(0, maxBottom - margin - anchor.bottom - GAP_PX);
    const preferredSpace = side === 'top' ? spaceAbove : spaceBelow;
    const oppositeSpace = side === 'top' ? spaceBelow : spaceAbove;
    const placement: 'top' | 'bottom' =
      preferredSpace >= bubble.height || oppositeSpace <= preferredSpace
        ? side
        : side === 'top' ? 'bottom' : 'top';

    const rawTop =
      placement === 'top'
        ? anchor.top - GAP_PX - bubble.height
        : anchor.bottom + GAP_PX;
    const rawLeft = anchor.left + anchor.width / 2 - bubble.width / 2;

    return {
      top: clamp(rawTop, minTop + margin, maxBottom - bubble.height - margin),
      left: clamp(rawLeft, minLeft + margin, maxRight - bubble.width - margin),
      placement,
    };
  }

  const spaceRight = Math.max(0, maxRight - margin - anchor.right - GAP_PX);
  const spaceLeft = Math.max(0, anchor.left - minLeft - margin - GAP_PX);
  const preferredSpace = side === 'right' ? spaceRight : spaceLeft;
  const oppositeSpace = side === 'right' ? spaceLeft : spaceRight;
  const placement: 'left' | 'right' =
    preferredSpace >= bubble.width || oppositeSpace <= preferredSpace
      ? side
      : side === 'right' ? 'left' : 'right';

  const rawLeft =
    placement === 'right'
      ? anchor.right + GAP_PX
      : anchor.left - GAP_PX - bubble.width;
  const rawTop = anchor.top + anchor.height / 2 - bubble.height / 2;

  return {
    top: clamp(rawTop, minTop + margin, maxBottom - bubble.height - margin),
    left: clamp(rawLeft, minLeft + margin, maxRight - bubble.width - margin),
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
  const tooltipId = useId();
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const bubbleRef = useRef<HTMLSpanElement | null>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animationFrame = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const [position, setPosition] = useState<TooltipPosition | null>(null);
  const lastPointerType = useRef<string | null>(null);

  const clearOpenTimer = useCallback(() => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearOpenTimer();
    setOpen(false);
    setPosition(null);
    if (sessionResetTimer) clearTimeout(sessionResetTimer);
    sessionResetTimer = setTimeout(() => {
      tooltipSessionActive = false;
      sessionResetTimer = null;
    }, 400);
  }, [clearOpenTimer]);

  const show = useCallback((immediate = false) => {
    clearOpenTimer();
    if (closeCurrent && closeCurrent !== hide) closeCurrent();
    closeCurrent = hide;
    if (sessionResetTimer) {
      clearTimeout(sessionResetTimer);
      sessionResetTimer = null;
    }

    const isFirst = !tooltipSessionActive;
    setInstant(!isFirst);
    openTimer.current = setTimeout(() => {
      setOpen(true);
      tooltipSessionActive = true;
    }, immediate ? 0 : isFirst ? OPEN_DELAY_MS : 0);
  }, [clearOpenTimer, hide]);

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    const bubble = bubbleRef.current;
    if (!anchor || !bubble) return;

    const anchorRect = anchor.getBoundingClientRect();
    // Layout dimensions are not affected by the entrance scale transform.
    const bubbleSize = { width: bubble.offsetWidth, height: bubble.offsetHeight };
    const viewport = window.visualViewport;

    setPosition(placeTooltip(
      {
        top: anchorRect.top,
        left: anchorRect.left,
        right: anchorRect.right,
        bottom: anchorRect.bottom,
        width: anchorRect.width,
        height: anchorRect.height,
      },
      bubbleSize,
      side,
      {
        width: viewport?.width ?? window.innerWidth,
        height: viewport?.height ?? window.innerHeight,
        offsetLeft: viewport?.offsetLeft ?? 0,
        offsetTop: viewport?.offsetTop ?? 0,
      },
    ));
  }, [side]);

  const schedulePositionUpdate = useCallback(() => {
    if (animationFrame.current !== null) cancelAnimationFrame(animationFrame.current);
    animationFrame.current = requestAnimationFrame(() => {
      animationFrame.current = null;
      updatePosition();
    });
  }, [updatePosition]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const viewport = window.visualViewport;
    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(schedulePositionUpdate)
      : null;

    if (anchorRef.current) resizeObserver?.observe(anchorRef.current);
    if (bubbleRef.current) resizeObserver?.observe(bubbleRef.current);

    // Keep the tooltip attached to its trigger instead of dismissing it on every scroll.
    window.addEventListener('scroll', schedulePositionUpdate, true);
    window.addEventListener('resize', schedulePositionUpdate);
    viewport?.addEventListener('resize', schedulePositionUpdate);
    viewport?.addEventListener('scroll', schedulePositionUpdate);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('scroll', schedulePositionUpdate, true);
      window.removeEventListener('resize', schedulePositionUpdate);
      viewport?.removeEventListener('resize', schedulePositionUpdate);
      viewport?.removeEventListener('scroll', schedulePositionUpdate);
      if (animationFrame.current !== null) {
        cancelAnimationFrame(animationFrame.current);
        animationFrame.current = null;
      }
    };
  }, [open, schedulePositionUpdate]);

  // A tooltip must not outlive the attention that opened it. The browser gives focus back to a
  // clicked control when its dialog closes or its window returns, and no leave or blur follows, so
  // the first pointer move elsewhere closes the tooltip, and so does leaving the window.
  useEffect(() => {
    if (!open) return;
    const onPointerMove = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!anchorRef.current?.contains(target) && !bubbleRef.current?.contains(target)) hide();
    };
    document.addEventListener('pointermove', onPointerMove);
    window.addEventListener('blur', hide);
    return () => {
      document.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('blur', hide);
    };
  }, [open, hide]);

  useEffect(() => () => {
    if (closeCurrent === hide) closeCurrent = null;
    clearOpenTimer();
    if (animationFrame.current !== null) cancelAnimationFrame(animationFrame.current);
  }, [clearOpenTimer, hide]);

  const offset =
    position?.placement === 'top'
      ? { y: 2 }
      : position?.placement === 'bottom'
        ? { y: -2 }
        : position?.placement === 'right'
          ? { x: -2 }
          : { x: 2 };

  if (!label) return <>{children}</>;

  const describedByChild = isValidElement(children)
    ? cloneElement(children as React.ReactElement<{ 'aria-describedby'?: string }>, {
        'aria-describedby': [
          (children.props as { 'aria-describedby'?: string })['aria-describedby'],
          open ? tooltipId : undefined,
        ].filter(Boolean).join(' ') || undefined,
      })
    : children;

  return (
    <span
      ref={anchorRef}
      className="relative inline-flex"
      aria-describedby={open && !isValidElement(children) ? tooltipId : undefined}
      onPointerDown={(event) => {
        lastPointerType.current = event.pointerType;
        // Pressing the control is the end of reading its name.
        if (!bubbleRef.current?.contains(event.target as Node)) hide();
      }}
      onPointerEnter={(event) => {
        lastPointerType.current = event.pointerType;
        if (event.pointerType !== 'touch') show();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== 'touch' && !bubbleRef.current?.contains(event.relatedTarget as Node | null)) hide();
      }}
      onFocus={(event) => {
        // Keyboard focus only: a click, and focus handed back after one, is not a question.
        if (event.target.matches(':focus-visible')) show(true);
      }}
      onBlur={(event) => {
        const nextTarget = event.relatedTarget as Node | null;
        if (!event.currentTarget.contains(nextTarget) && nextTarget !== bubbleRef.current) {
          lastPointerType.current = null;
          hide();
        }
      }}
      onKeyDown={(event) => {
        lastPointerType.current = null;
        if (event.key === 'Escape') hide();
      }}
    >
      {describedByChild}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div
                className="pointer-events-none fixed z-[var(--z-tooltip)]"
                style={{
                  top: position?.top ?? 0,
                  left: position?.left ?? 0,
                  visibility: position ? 'visible' : 'hidden',
                }}
              >
                <motion.span
                  ref={bubbleRef}
                  id={tooltipId}
                  role="tooltip"
                  tabIndex={0}
                  onPointerEnter={() => clearOpenTimer()}
                  onPointerLeave={hide}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) hide();
                  }}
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
                  className="pointer-events-auto block max-w-[var(--tooltip-max-inline)] max-h-[var(--tooltip-max-block)] overflow-y-auto whitespace-normal break-words rounded-md border border-[var(--border)] bg-[var(--popover)] px-2 py-1 text-xs font-medium leading-snug text-[var(--foreground)] shadow-[var(--shadow-popover)]"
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
