import React, { useCallback, useEffect, useRef, useState } from 'react';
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
 */

let tooltipSessionActive = false;
let sessionResetTimer: ReturnType<typeof setTimeout> | null = null;

const OPEN_DELAY_MS = 320;
const GAP_PX = 6;

type TooltipSide = 'top' | 'bottom' | 'right' | 'left';

interface TooltipPosition {
  top: number;
  left: number;
  placement: TooltipSide;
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

  const measure = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();

    // The collapsed sidebar rail puts its tooltips beside the icon, the way the
    // reference does, so a vertical side only flips when there is no room above.
    if (side === 'right' || side === 'left') {
      setPosition({
        top: rect.top + rect.height / 2,
        left: side === 'right' ? rect.right + GAP_PX : rect.left - GAP_PX,
        placement: side,
      });
      return;
    }

    const wantsTop = side === 'top';
    const fitsAbove = rect.top > 40;
    const placement: 'top' | 'bottom' = wantsTop && !fitsAbove ? 'bottom' : wantsTop ? 'top' : 'bottom';
    setPosition({
      top: placement === 'top' ? rect.top - GAP_PX : rect.bottom + GAP_PX,
      left: rect.left + rect.width / 2,
      placement,
    });
  }, [side]);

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
        measure();
        setOpen(true);
        tooltipSessionActive = true;
      },
      isFirst ? OPEN_DELAY_MS : 0,
    );
  }, [measure]);

  const hide = useCallback(() => {
    clearOpenTimer();
    setOpen(false);
    if (sessionResetTimer) clearTimeout(sessionResetTimer);
    sessionResetTimer = setTimeout(() => {
      tooltipSessionActive = false;
    }, 400);
  }, []);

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
            {open && position && (
              <div
                aria-hidden="true"
                className="pointer-events-none fixed z-[70]"
                style={{
                  top: position.top,
                  left: position.left,
                  transform:
                    position.placement === 'top'
                      ? 'translate(-50%, -100%)'
                      : position.placement === 'bottom'
                        ? 'translate(-50%, 0)'
                        : position.placement === 'right'
                          ? 'translate(0, -50%)'
                          : 'translate(-100%, -50%)',
                }}
              >
                <motion.span
                  initial={
                    instant || reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94, ...offset }
                  }
                  animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
                  exit={instant || reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, ...offset }}
                  transition={{ duration: instant ? 0 : DURATION.tooltip, ease: EASE_OUT }}
                  style={{
                    transformOrigin:
                      position.placement === 'top'
                        ? 'bottom center'
                        : position.placement === 'bottom'
                          ? 'top center'
                          : position.placement === 'right'
                            ? 'center left'
                            : 'center right',
                  }}
                  className="block whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--popover)] px-2 py-1 text-[11px] font-medium text-[var(--foreground)] shadow-[var(--shadow-popover)]"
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
