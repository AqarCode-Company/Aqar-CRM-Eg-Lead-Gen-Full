import { describe, expect, it } from 'vitest';
import { formatVisibleOfTotal } from './formatting';

describe('formatVisibleOfTotal', () => {
  it('shows the visible rows against the counted total', () => {
    expect(formatVisibleOfTotal(50, 1583)).toBe('50 / 1,583');
  });

  it('does not repeat the page size as the total', () => {
    expect(formatVisibleOfTotal(500, 1583)).not.toBe('500 / 500');
  });

  it('raises a stale total that is smaller than what is on screen', () => {
    expect(formatVisibleOfTotal(500, 480)).toBe('500 / 500');
  });

  it('treats a missing total as zero without going negative', () => {
    expect(formatVisibleOfTotal(0, Number.NaN)).toBe('0 / 0');
  });

  it('keeps an empty list at zero over the real total', () => {
    expect(formatVisibleOfTotal(0, 1583)).toBe('0 / 1,583');
  });
});
