import { describe, expect, test } from 'bun:test';
import {
  busyNights,
  canTake,
  icsDate,
  nightsOf,
  parseIcs,
  parseIcsDate,
  reconcile,
  toIcs,
} from './channelSync.js';

const feed = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Booking.com//Channel Manager//EN',
  'BEGIN:VEVENT',
  'UID:booking-1@booking.com',
  'DTSTART;VALUE=DATE:20260117',
  'DTEND;VALUE=DATE:20260120',
  'SUMMARY:CLOSED - Not available',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:airbnb-9@airbnb.com',
  'DTSTART;VALUE=DATE:20260125',
  'DTEND;VALUE=DATE:20260126',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('channel sync calendar', () => {
  test('reads dates and timestamps, and rejects anything else', () => {
    expect(parseIcsDate('20260117')).toEqual({ iso: '2026-01-17', allDay: true });
    expect(parseIcsDate('20260117T140000Z')).toEqual({ iso: '2026-01-17T14:00:00Z', allDay: false });
    expect(parseIcsDate('17 Jan 2026')).toBeNull();
  });

  test('parses both channels out of one feed', () => {
    const events = parseIcs(feed);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ uid: 'booking-1@booking.com', start: '2026-01-17', end: '2026-01-20', allDay: true });
    expect(events[1]?.summary).toBeNull();
  });

  test('an unreadable feed is empty, not an exception', () => {
    expect(parseIcs('<html>not a calendar</html>')).toEqual([]);
    expect(parseIcs('')).toEqual([]);
  });

  test('unfolds a line the feed wrapped', () => {
    const wrapped = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:long', 'DTSTART;VALUE=DATE:2026', ' 0117', 'DTEND;VALUE=DATE:20260118', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    expect(parseIcs(wrapped)[0]?.start).toBe('2026-01-17');
  });

  test('counts nights, not days: a stay that ends the 20th holds the 17th, 18th and 19th', () => {
    expect(nightsOf({ start: '2026-01-17', end: '2026-01-20' })).toEqual(['2026-01-17', '2026-01-18', '2026-01-19']);
    expect(nightsOf({ start: '2026-01-17', end: '2026-01-17' })).toEqual([]);
    expect(nightsOf({ start: 'not-a-date', end: '2026-01-20' })).toEqual([]);
  });

  test('merges the nights of every range without duplicates', () => {
    const nights = busyNights([
      { start: '2026-01-17', end: '2026-01-19' },
      { start: '2026-01-18', end: '2026-01-20' },
    ]);
    expect(nights).toEqual(['2026-01-17', '2026-01-18', '2026-01-19']);
  });

  test('a stay that starts the day another ends is free', () => {
    const busy = busyNights([{ start: '2026-01-17', end: '2026-01-20' }]);
    expect(canTake({ start: '2026-01-20', end: '2026-01-22' }, busy)).toBe(true);
    expect(canTake({ start: '2026-01-19', end: '2026-01-21' }, busy)).toBe(false);
  });

  test('reconcile names what arrived and what went, by night', () => {
    const { added, removed } = reconcile(['2026-01-17', '2026-01-18'], ['2026-01-18', '2026-01-19']);
    expect(added).toEqual(['2026-01-19']);
    expect(removed).toEqual(['2026-01-17']);
  });

  test('writes our own feed with contiguous nights merged', () => {
    const ics = toIcs(['2026-01-19', '2026-01-17', '2026-01-18', '2026-02-01'], { name: 'Dahab Hostel', now: new Date('2026-01-10T09:00:00Z') });
    expect(ics.startsWith('BEGIN:VCALENDAR')).toBe(true);
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
    expect(ics).toContain('X-WR-CALNAME:Dahab Hostel');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('DTSTART;VALUE=DATE:20260117');
    expect(ics).toContain('DTEND;VALUE=DATE:20260120');
    expect(ics).toContain('DTSTART;VALUE=DATE:20260201');
  });

  test('an empty calendar still writes a valid feed', () => {
    const ics = toIcs([], { name: 'Empty' });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).not.toContain('BEGIN:VEVENT');
  });

  test('round trip: our feed reads back as the same nights', () => {
    const nights = ['2026-03-01', '2026-03-02', '2026-03-05'];
    const events = parseIcs(toIcs(nights, { name: 'x' }));
    expect(busyNights(events.map((event) => ({ start: event.start, end: event.end })))).toEqual(nights);
    expect(icsDate('2026-03-01')).toBe('20260301');
  });
});
