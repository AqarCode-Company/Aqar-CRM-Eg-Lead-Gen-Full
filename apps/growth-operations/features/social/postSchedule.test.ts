import { describe, expect, it } from 'vitest';
import { postInstant } from './postSchedule';
import { postErrorText, writeFailureText } from './socialCopy';

describe('when a post goes out', () => {
  it('reads the offset at the post date, so a summer post is on the summer clock', () => {
    expect(postInstant('2027-01-10', '19:00', 'Africa/Cairo')).toEqual({ at: new Date('2027-01-10T17:00:00Z'), offsetMinutes: 120 });
    expect(postInstant('2027-07-10', '19:00', 'Africa/Cairo')).toEqual({ at: new Date('2027-07-10T16:00:00Z'), offsetMinutes: 180 });
    expect(postInstant('2027-01-10', '19:00', 'Asia/Riyadh')).toEqual({ at: new Date('2027-01-10T16:00:00Z'), offsetMinutes: 180 });
  });

  it('keeps the day when the UTC day is another one', () => {
    expect(postInstant('2027-01-10', '01:00', 'Asia/Riyadh').at.toISOString()).toBe('2027-01-09T22:00:00.000Z');
  });
});

describe('what a stored failure says', () => {
  it('tells a silent provider from a refused text, and never prints the log line', () => {
    expect(writeFailureText('model', 'ar')).not.toBe(writeFailureText('invented_number', 'ar'));
    expect(postErrorText('invented_number: The post claims 40%.', 'ar')).toBe(writeFailureText('invented_number', 'ar'));
    expect(postErrorText('fetch failed', 'ar')).not.toContain('fetch');
    expect(postErrorText('مش مناسب للموسم', 'ar')).toBe('مش مناسب للموسم');
  });
});
