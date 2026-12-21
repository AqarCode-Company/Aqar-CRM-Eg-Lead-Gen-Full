import { useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import type { Transition, Variants } from 'motion/react';

/**
 * Shared motion tokens for the CRM.
 *
 * Every animation in the app pulls its curve, duration and spring from here so the
 * product has one motion language instead of a per-component guess. Values follow
 * the house animation rules: strong custom easings (built-in CSS easings are too
 * weak for UI), UI motion under 300ms, springs only where something is physical,
 * and reduced motion as a gentler variant rather than nothing at all.
 */

/** Strong ease-out for anything entering or exiting. */
export const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

/** Strong ease-in-out for movement on screen (lane collapse, board shifts). */
export const EASE_IN_OUT: [number, number, number, number] = [0.77, 0, 0.175, 1];

export const DURATION = {
  /** Press feedback: 100-160ms. */
  press: 0.12,
  /** Tooltips and small popovers: 125-200ms. */
  tooltip: 0.14,
  /** Default UI transition. */
  ui: 0.18,
  /** Route content entrance; no exit delay or navigation lock. */
  route: 0.2,
  /** Mobile navigation drawer and large surface movement. */
  surface: 0.26,
  /** Dashboard and short-list entrance. */
  entrance: 0.32,
  /** First presentation of real chart data. */
  data: 0.5,
  /** Lane collapse/expand: on-screen movement, still under 300ms. */
  lane: 0.24,
} as const;

/** Card lift: physical, so a spring, with bounce kept subtle. */
export const SPRING_LIFT: Transition = { type: 'spring', duration: 0.28, bounce: 0.08 };

/** Entering cards and lanes: fade plus a short rise, never from scale(0). */
export const enterFrom: Variants = {
  hidden: { opacity: 0, y: 6, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: DURATION.ui, ease: EASE_OUT },
  },
};

/** Reduced-motion counterpart: same timing, opacity only, no movement. */
export const enterFromReduced: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: DURATION.ui, ease: EASE_OUT } },
};

/** Lane body: height is the documented accordion exception; transform/opacity elsewhere. */
export const laneBody: Variants = {
  open: {
    height: 'auto',
    opacity: 1,
    transition: { duration: DURATION.lane, ease: EASE_IN_OUT },
  },
  closed: {
    height: 0,
    opacity: 0,
    transition: { duration: DURATION.lane, ease: EASE_IN_OUT },
  },
};

/** Shadow that appears rather than jumps: fades in on the card's hover layer. */
export const shadowLayer: Variants = {
  rest: { opacity: 0, transition: { duration: DURATION.ui, ease: EASE_OUT } },
  hover: { opacity: 1, transition: { duration: DURATION.ui, ease: EASE_OUT } },
};

export interface MotionPrefs {
  /** The user asked for less motion: keep comprehension, drop movement. */
  reduce: boolean;
  /** Real pointer with hover: the only place hover motion is allowed to run. */
  hoverEnabled: boolean;
}

/**
 * Reads both the reduced-motion preference and whether this device actually
 * hovers, so hover motion never fires from a tap on a touch screen.
 */
export function useMotionPrefs(): MotionPrefs {
  const prefersReduced = useReducedMotion();
  const [canHover, setCanHover] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setCanHover(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  // Motion preference is unknown during the first render/hydration. Fail closed until
  // the browser resolves it so decorative movement never flashes before the user
  // preference is applied. `false` is the only state that opts into movement.
  const reduce = prefersReduced !== false;
  return { reduce, hoverEnabled: canHover && !reduce };
}
