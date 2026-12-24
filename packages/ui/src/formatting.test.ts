import { describe, expect, it } from 'vitest';
import {
  formatDateOnly,
  formatDateTime,
  formatNumber,
  formatVisibleOfTotal,
  toDateInputValue,
  toDateTimeInputValue,
} from './formatting';

/**
 * The formatting rules the whole product reads through: Latin digits even in Arabic, a fixed
 * timezone, an em dash for nothing, and a "visible / total" figure that never reads smaller than
 * what is on the screen.
 */

const instant = new Date('2026-12-24T09:05:00.000Z');

describe('formatDateTime', () => {
  it('renders in the workspace timezone rather than the machine time', () => {
    const cairo = formatDateTime(instant, 'en', 'Africa/Cairo');
    const london = formatDateTime(instant, 'en', 'Europe/London');
    expect(cairo).not.toBe(london);
    expect(cairo).toContain('2026');
    expect(cairo).toContain('11'); // 09:05 UTC is 11:05 in Cairo in December
  });

  it('keeps Latin digits in Arabic, which is the specification', () => {
    const arabic = formatDateTime(instant, 'ar', 'Africa/Cairo');
    expect(arabic).toMatch(/[0-9]/);
    // No Arabic-Indic digits (٠-٩) anywhere in the output.
    expect(arabic).not.toMatch(/[\u0660-\u0669]/);
  });

  it('says nothing with an em dash rather than "Invalid Date"', () => {
    expect(formatDateTime(null, 'ar')).toBe('—');
    expect(formatDateTime(undefined, 'en')).toBe('—');
    expect(formatDateTime(new Date('not a date'), 'en')).toBe('—');
  });

  it('falls back to an ISO slice for a timezone the runtime refuses', () => {
    expect(formatDateTime(instant, 'en', 'Not/AZone')).toBe('2026-12-24 09:05');
  });
});

describe('formatDateOnly', () => {
  it('drops the time and keeps the day in the given timezone', () => {
    expect(formatDateOnly(instant, 'en', 'Africa/Cairo')).toContain('2026');
    expect(formatDateOnly(instant, 'en', 'Africa/Cairo')).not.toContain(':');
  });

  it('falls back to the ISO date for an unknown timezone', () => {
    expect(formatDateOnly(instant, 'en', 'Not/AZone')).toBe('2026-12-24');
  });
});

describe('formatNumber', () => {
  it('groups thousands and refuses to invent a value', () => {
    expect(formatNumber(1583)).toBe('1,583');
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(undefined)).toBe('—');
    expect(formatNumber(Number.NaN)).toBe('—');
  });
});

describe('the input values', () => {
  it('pads a local date and a local minute', () => {
    const local = new Date(2026, 0, 5, 7, 4);
    expect(toDateInputValue(local)).toBe('2026-01-05');
    expect(toDateTimeInputValue(local)).toBe('2026-01-05T07:04');
  });

  it('is empty rather than invalid for a missing date', () => {
    expect(toDateInputValue(null)).toBe('');
    expect(toDateTimeInputValue(new Date('nope'))).toBe('');
  });
});

describe('formatVisibleOfTotal', () => {
  it('shows the page against the count', () => {
    expect(formatVisibleOfTotal(50, 1583)).toBe('50 / 1,583');
  });

  it('never shows a total smaller than what is on the screen', () => {
    // A count that resolved before a write must not read as fewer rows than the user can see.
    expect(formatVisibleOfTotal(60, 50)).toBe('60 / 60');
  });

  it('survives nonsense without printing NaN', () => {
    expect(formatVisibleOfTotal(Number.NaN, Number.NaN)).toBe('0 / 0');
    expect(formatVisibleOfTotal(-5, -1)).toBe('0 / 0');
    expect(formatVisibleOfTotal(3.7, 10.2)).toBe('3 / 10');
  });
});
