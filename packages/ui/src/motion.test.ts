// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { DURATION, EASE_IN_OUT, EASE_OUT, SPRING_LIFT, enterFrom, enterFromReduced, laneBody } from './motion';

/**
 * The motion tokens, held to the house rules the file itself states: UI motion under 300ms, strong
 * custom curves rather than built-in CSS easings, a reduced-motion variant that keeps the timing and
 * drops the movement, and no entrance from `scale(0)`.
 */

describe('the motion tokens', () => {
  it('keeps every interactive UI duration under 300ms', () => {
    // The file's own rule is about UI motion: press, tooltip, transition, route, surface, lane. The
    // two content timings are deliberate exceptions, not oversights - `entrance` (0.32s) is a
    // dashboard or short list arriving once, and `data` (0.5s) is the first presentation of real
    // chart data - so they are bounded separately rather than the ceiling being raised for
    // everything. Moving a token is a behaviour change, not a test fix.
    const interactive = ['press', 'tooltip', 'ui', 'route', 'surface', 'lane'] as const;
    for (const name of interactive) {
      const seconds = DURATION[name];
      expect(seconds, name).toBeGreaterThan(0);
      expect(seconds, name).toBeLessThanOrEqual(0.3);
    }
    expect(DURATION.entrance).toBeLessThanOrEqual(0.35);
    expect(DURATION.data).toBeLessThanOrEqual(0.5);
  });

  it('uses custom cubic-bezier curves rather than the built-in keywords', () => {
    for (const curve of [EASE_OUT, EASE_IN_OUT]) {
      expect(curve).toHaveLength(4);
      // A custom curve is not the identity curve and not the CSS default.
      expect(curve).not.toEqual([0.25, 0.1, 0.25, 1]);
      expect(curve).not.toEqual([0, 0, 1, 1]);
    }
  });

  it('makes the card lift a spring with a small bounce', () => {
    expect(SPRING_LIFT.type).toBe('spring');
    expect(Number(SPRING_LIFT.bounce ?? 0)).toBeLessThanOrEqual(0.15);
  });

  it('enters from a rise, never from nothing', () => {
    const hidden = (enterFrom.hidden ?? {}) as Record<string, unknown>;
    expect(hidden).toMatchObject({ opacity: 0, y: 6 });
    expect(Number(hidden.scale ?? 1)).toBeGreaterThan(0);
  });

  it('drops the movement but keeps the timing when motion is reduced', () => {
    expect(enterFromReduced.hidden).toEqual({ opacity: 0 });
    expect(enterFromReduced.visible).toMatchObject({
      opacity: 1,
      transition: { duration: DURATION.ui, ease: EASE_OUT },
    });
  });

  it('animates the lane body by height, the documented accordion exception', () => {
    expect(laneBody.open).toMatchObject({ height: 'auto', opacity: 1 });
    expect(laneBody.closed).toMatchObject({ height: 0, opacity: 0 });
  });
});
