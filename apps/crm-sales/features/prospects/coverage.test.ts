import { describe, expect, it } from 'vitest';
import { daysTo, leftTo, sharePercent } from './coverage';

describe('coverage arithmetic', () => {
  it('never shows a target before it is reached', () => {
    expect(sharePercent({ total: 359, contacted: 179 })).toBe(49);
    expect(leftTo({ total: 359, contacted: 179 }, 50)).toBe(1);
    expect(leftTo({ total: 359, contacted: 180 }, 50)).toBe(0);
    expect(sharePercent({ total: 0, contacted: 0 })).toBe(0);
  });

  it('counts whole working days, and none once the target is reached', () => {
    expect(daysTo({ total: 359, contacted: 0 }, 50, 20)).toBe(9);
    expect(daysTo({ total: 359, contacted: 0 }, 100, 20)).toBe(18);
    expect(daysTo({ total: 10, contacted: 9 }, 50, 20)).toBe(0);
  });

  it('has no answer while the pace is empty', () => {
    expect(daysTo({ total: 10, contacted: 0 }, 50, Number(''))).toBeNull();
    expect(daysTo({ total: 10, contacted: 0 }, 50, Number.NaN)).toBeNull();
  });
});
