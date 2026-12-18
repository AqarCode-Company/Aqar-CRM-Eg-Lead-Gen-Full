import type { Transition, Variants } from 'motion/react';
import { motionDistance, motionDuration, motionEase } from './motionTokens';

/** Reusable variants. Apply only to meaningful surfaces, not every DOM node. */
export const pageEntrance: Variants = {
  hidden: { opacity: 0, y: motionDistance.entrance },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: motionDuration.standard, ease: motionEase.enter },
  },
  exit: {
    opacity: 0,
    y: -motionDistance.subtle,
    transition: { duration: motionDuration.small, ease: motionEase.reversible },
  },
};

export const subtleEntrance: Variants = {
  hidden: { opacity: 0, y: motionDistance.subtle },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: motionDuration.entrance, ease: motionEase.enter },
  },
};

export const dialogTransition: Transition = {
  duration: motionDuration.dialog,
  ease: motionEase.enter,
};

export const drawerTransition: Transition = {
  duration: motionDuration.surface,
  ease: motionEase.reversible,
};

export const dropdownTransition: Transition = {
  duration: motionDuration.small,
  ease: motionEase.enter,
};

/** Use for short lists only; do not stagger long tables or virtualized content. */
export const createStaggerTransition = (staggerChildren = 0.05): Transition => ({
  staggerChildren,
  delayChildren: 0.02,
});
