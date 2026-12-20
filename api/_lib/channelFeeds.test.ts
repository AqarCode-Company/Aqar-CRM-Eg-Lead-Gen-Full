import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  CHANNELS,
  STALE_AFTER_MINUTES,
  fetchCalendar,
  newOutToken,
  nightsFromIcs,
  outFeedPath,
  outFeedUrl,
  retryDelayMinutes,
  validateFeedInput,
} from './channelFeeds';

const CALENDAR = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Booking.com//Calendar//EN',
  'BEGIN:VEVENT',
  'UID:res-1',
  'DTSTART;VALUE=DATE:20270103',
  'DTEND;VALUE=DATE:20270106',
  'SUMMARY:Reserved',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:res-2',
  'DTSTART;VALUE=DATE:20270110',
  'DTEND;VALUE=DATE:20270112',
  'SUMMARY:Reserved',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('feed-night ownership', () => {
  it('never rewrites workspace_id when a night row already exists', () => {
    // A night row belongs to the workspace that owns its feed, and the composite foreign key
    // (workspace_id, feed_id) says so. If the upsert's conflict branch set workspace_id, a row
    // carrying the same feed and night under another workspace could be moved into the syncing
    // workspace instead of being left alone.
    const source = readFileSync(new URL('./channelFeeds.ts', import.meta.url), 'utf8');
    const conflict = source.match(/on conflict \(feed_id, night\) do update set ([^`]+)/);
    expect(conflict).not.toBeNull();
    expect(conflict?.[1]).not.toMatch(/workspace_id/);
  });
});

describe('validateFeedInput', () => {
  it('takes a readable feed with an https calendar', () => {
    const result = validateFeedInput({
      channel: 'booking',
      listingName: 'فندق كليوباترا ريزيدنس',
      direction: 'in',
      icsUrl: 'https://ical.booking.com/v1/export?t=abc',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.channel).toBe('booking');
      expect(result.value.icsUrl).toBe('https://ical.booking.com/v1/export?t=abc');
      expect(result.value.companyId).toBeNull();
    }
  });

  it('refuses a feed to read that has no calendar address', () => {
    const result = validateFeedInput({ channel: 'airbnb', listingName: 'Marina view', direction: 'in' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('ICS_URL_REQUIRED');
  });

  it('refuses a calendar address that is not http or https', () => {
    const result = validateFeedInput({
      channel: 'airbnb',
      listingName: 'Marina view',
      direction: 'in',
      icsUrl: 'file:///etc/passwd',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('ICS_URL_INVALID');
  });

  it('drops any address on a feed we publish, so our own calendar is the only source', () => {
    const result = validateFeedInput({
      channel: 'booking',
      listingName: 'Cleopatra residence',
      direction: 'out',
      icsUrl: 'https://ical.booking.com/v1/export?t=abc',
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.icsUrl).toBeNull();
  });

  it('refuses an unknown channel and a listing name that is too short', () => {
    expect(validateFeedInput({ channel: 'agoda', listingName: 'X hotel', direction: 'in', icsUrl: 'https://a.test/x.ics' }).ok).toBe(false);
    const short = validateFeedInput({ channel: 'other', listingName: 'X', direction: 'in', icsUrl: 'https://a.test/x.ics' });
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.code).toBe('LISTING_NAME');
    expect(CHANNELS).toContain('expedia');
  });
});

describe('nightsFromIcs', () => {
  it('turns each stay into the nights it holds', () => {
    expect(nightsFromIcs(CALENDAR)).toEqual([
      '2027-01-03',
      '2027-01-04',
      '2027-01-05',
      '2027-01-10',
      '2027-01-11',
    ]);
  });

  it('reads nothing out of something that is not a calendar', () => {
    expect(nightsFromIcs('<html>not a calendar</html>')).toEqual([]);
  });
});

describe('fetchCalendar', () => {
  it('retries once and succeeds on the second answer', async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce(new Response(CALENDAR, { status: 200 }));
    const result = await fetchCalendar('https://ical.test/x.ics', fetchImpl as unknown as typeof fetch, async () => true);
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('does not retry a 404, and answers with a code the screen words', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('Not found', { status: 404 }));
    const result = await fetchCalendar('https://ical.test/x.ics', fetchImpl as unknown as typeof fetch, async () => true);
    expect(result).toEqual({ ok: false, code: 'HTTP_404' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('refuses a page that is not a calendar', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('<html>login</html>', { status: 200 }));
    const result = await fetchCalendar('https://ical.test/x.ics', fetchImpl as unknown as typeof fetch, async () => true);
    expect(result).toEqual({ ok: false, code: 'NOT_CALENDAR' });
  });

  it('gives up after the second failure', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('busy', { status: 503 }));
    const result = await fetchCalendar('https://ical.test/x.ics', fetchImpl as unknown as typeof fetch, async () => true);
    expect(result).toEqual({ ok: false, code: 'HTTP_5XX' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('refuses a non-public host without fetching it', async () => {
    const fetchImpl = vi.fn();
    const result = await fetchCalendar('https://internal.example/x.ics', fetchImpl as unknown as typeof fetch, async () => false);
    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses a non-http address or embedded credentials', async () => {
    const fetchImpl = vi.fn();
    const check = vi.fn(async () => true);
    expect((await fetchCalendar('ftp://ical.test/x.ics', fetchImpl as unknown as typeof fetch, check)).ok).toBe(false);
    expect((await fetchCalendar('https://user:pass@ical.test/x.ics', fetchImpl as unknown as typeof fetch, check)).ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('follows a redirect only after checking the new host too', async () => {
    const check = vi.fn(async () => true);
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://cdn.test/y.ics' } }))
      .mockResolvedValueOnce(new Response(CALENDAR, { status: 200 }));
    const result = await fetchCalendar('https://ical.test/x.ics', fetchImpl as unknown as typeof fetch, check);
    expect(result.ok).toBe(true);
    expect(check).toHaveBeenNthCalledWith(1, 'ical.test');
    expect(check).toHaveBeenNthCalledWith(2, 'cdn.test');
  });

  it('does not follow a redirect to a host the check refuses', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'http://private.test/secret' } }));
    const check = vi.fn(async (host: string) => host !== 'private.test');
    const result = await fetchCalendar('https://ical.test/x.ics', fetchImpl as unknown as typeof fetch, check);
    expect(result.ok).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('stops after the redirect limit', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(null, { status: 302, headers: { location: 'https://ical.test/again' } }),
    );
    const result = await fetchCalendar('https://ical.test/x.ics', fetchImpl as unknown as typeof fetch, async () => true);
    expect(result.ok).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });
});

describe('retryDelayMinutes', () => {
  it('waits longer after each consecutive failure', () => {
    expect(retryDelayMinutes(1)).toBe(5);
    expect(retryDelayMinutes(2)).toBe(15);
    expect(retryDelayMinutes(3)).toBe(60);
    expect(retryDelayMinutes(4)).toBe(STALE_AFTER_MINUTES);
  });

  it('settles at the ordinary staleness window instead of growing without bound', () => {
    expect(retryDelayMinutes(9)).toBe(STALE_AFTER_MINUTES);
    expect(retryDelayMinutes(500)).toBe(STALE_AFTER_MINUTES);
  });

  it('treats a missing or nonsensical count as the first failure', () => {
    expect(retryDelayMinutes(0)).toBe(5);
    expect(retryDelayMinutes(-3)).toBe(5);
    expect(retryDelayMinutes(1.7)).toBe(5);
  });
});

describe('out feed addresses', () => {
  it('carries an opaque token and never the workspace id', () => {
    const token = newOutToken();
    expect(token).toMatch(/^[0-9a-f]{48}$/);
    expect(outFeedPath(token)).toBe(`/api/channels/feed?token=${token}`);
    expect(outFeedPath(token)).not.toContain('workspace');
  });

  it('stays relative when APP_URL is not configured, and absolute when it is', () => {
    const token = 'abc123';
    const before = process.env.APP_URL;
    delete process.env.APP_URL;
    expect(outFeedUrl(token)).toBe('/api/channels/feed?token=abc123');
    process.env.APP_URL = 'https://crm.example.test/';
    expect(outFeedUrl(token)).toBe('https://crm.example.test/api/channels/feed?token=abc123');
    if (before === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = before;
  });
});
