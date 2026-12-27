/** The arithmetic of the coverage card: shares, what is left, and the working days it takes. */

export interface Worked {
  total: number;
  contacted: number;
}

const PACE_KEY = 'aqar.prospects.pace';
/** A starting figure until the reader sets their own. */
const DEFAULT_PACE = '20';

/** Rounded down, so a place is never shown at a target it has not reached. */
export function sharePercent({ total, contacted }: Worked): number {
  return total > 0 ? Math.floor((contacted / total) * 100) : 0;
}

/** How many more companies must be contacted for `target` per cent of the place. */
export function leftTo({ total, contacted }: Worked, target: number): number {
  return Math.max(0, Math.ceil((total * target) / 100) - contacted);
}

/** Whole working days to `target` per cent, or null while the pace is not a usable number. */
export function daysTo(worked: Worked, target: number, perDay: number): number | null {
  const left = leftTo(worked, target);
  if (left === 0) return 0;
  return perDay >= 1 ? Math.ceil(left / perDay) : null;
}

/** The pace the reader typed last on this device. */
export function readPace(): string {
  try {
    return localStorage.getItem(PACE_KEY) ?? DEFAULT_PACE;
  } catch {
    return DEFAULT_PACE;
  }
}

export function writePace(pace: string): void {
  try {
    if (Number(pace) >= 1) localStorage.setItem(PACE_KEY, pace);
  } catch {
    /* a blocked storage API must not break the screen */
  }
}
