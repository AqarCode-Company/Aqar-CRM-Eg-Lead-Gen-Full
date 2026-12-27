import { describe, expect, it } from 'vitest';
import { feedAddress, upcomingDays } from './channelCalendar';

describe('the channel calendar', () => {
  it('starts on the property day, not the UTC day', () => {
    // 00:30 in Riyadh on the 11th is still the 10th in UTC.
    const now = new Date('2026-07-10T21:30:00Z');
    expect(upcomingDays('Asia/Riyadh', 2, now)).toEqual(['2026-07-11', '2026-07-12']);
    expect(upcomingDays('UTC', 1, now)).toEqual(['2026-07-10']);
    expect(upcomingDays('not/a-zone', 1, now)).toEqual(['2026-07-10']);
  });

  it('builds the published address on the host that answers it', () => {
    expect(feedAddress('/api/ics/x', 'https://api.example.test/api/db', 'https://app.example.test')).toBe('https://api.example.test/api/ics/x');
    expect(feedAddress('/api/ics/x', undefined, 'https://app.example.test')).toBe('https://app.example.test/api/ics/x');
    expect(feedAddress('https://set.example.test/x', undefined, '')).toBe('https://set.example.test/x');
    expect(feedAddress(null, undefined, '')).toBeNull();
  });
});
