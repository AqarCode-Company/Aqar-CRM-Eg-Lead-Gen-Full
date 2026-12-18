/**
 * Shared motion timings for the AqarCode CRM.
 *
 * Keep these values short and purposeful. Prefer opacity/transform animations;
 * never use motion to communicate business state or fabricate progress.
 */
export const motionDuration = {
  micro: 0.12,
  small: 0.16,
  standard: 0.2,
  dialog: 0.22,
  surface: 0.26,
  entrance: 0.32,
  data: 0.55,
} as const;

export const motionEase = {
  enter: [0.16, 1, 0.3, 1] as const,
  standard: [0.22, 1, 0.36, 1] as const,
  reversible: [0.4, 0, 0.2, 1] as const,
} as const;

export const motionDistance = {
  subtle: 2,
  entrance: 6,
} as const;
