import { describe, expect, it } from 'vitest';
import { dateTimeInTimezoneToUtc, startOfDayInTimezone } from './timezone';

describe('startOfDayInTimezone', () => {
  it('uses the workspace calendar day rather than the browser calendar day', () => {
    const instant = new Date('2026-12-23T01:00:00.000Z');
    const cairo = startOfDayInTimezone(instant, 'Africa/Cairo');
    const dubai = startOfDayInTimezone(instant, 'Asia/Dubai');

    expect(cairo.toISOString()).toBe('2026-12-22T22:00:00.000Z');
    expect(dubai.toISOString()).toBe('2026-12-22T20:00:00.000Z');
  });

  it('advances by calendar days across a daylight-saving transition', () => {
    const beforeTransition = new Date('2026-03-07T17:00:00.000Z');
    const today = startOfDayInTimezone(beforeTransition, 'America/New_York');
    const tomorrow = startOfDayInTimezone(beforeTransition, 'America/New_York', 1);

    expect(today.toISOString()).toBe('2026-03-07T05:00:00.000Z');
    expect(tomorrow.toISOString()).toBe('2026-03-08T05:00:00.000Z');
  });
});

describe('dateTimeInTimezoneToUtc', () => {
  it('interprets a follow-up time in the workspace timezone', () => {
    expect(dateTimeInTimezoneToUtc('2026-12-23', '10:00', 'Asia/Dubai').toISOString())
      .toBe('2026-12-23T06:00:00.000Z');
  });
});
