import { describe, expect, it } from 'vitest';
import { buildMonthPlan, monthDays, monthStart, slotInstant, zoneOffsetMinutes } from './socialPlan';
import { entriesForAudience, entryFitsAudience, MARKET_ENTRIES, marketEntry } from './socialMarket';

/**
 * The plan is arithmetic, so it is tested as arithmetic: the days are the days of that month, the
 * cadence is the cadence, the same month gives the same plan, and a guest page never gets an
 * owner's complaint to publish.
 */
describe('the month plan', () => {
  it('knows the days of a month without a timezone', () => {
    expect(monthDays('2026-12')).toMatchObject({ days: 31, firstWeekday: 2 });
    expect(monthDays('2028-02')).toMatchObject({ days: 29 });
    expect(monthDays('2026-02')).toMatchObject({ days: 28 });
    expect(monthDays('2026-13')).toBeNull();
    expect(monthDays('December')).toBeNull();
  });

  it('plans the month on the account’s cadence and nowhere else', () => {
    const slots = buildMonthPlan({ month: '2026-12', audience: 'guest', perWeek: 4 });
    const weekdays = new Set(slots.map((slot) => new Date(`${slot.date}T00:00:00Z`).getUTCDay()));
    expect([...weekdays].sort()).toEqual([0, 2, 4, 6]);
    // December 2026 has five Sundays, five Tuesdays, four Thursdays and four Saturdays.
    expect(slots.length).toBe(18);
    expect(slots[0].date).toBe('2026-12-01');
    expect(slots.every((slot) => slot.date.startsWith('2026-12'))).toBe(true);
  });

  it('carries three posts a week on a page and four on Instagram when asked', () => {
    const page = buildMonthPlan({ month: '2026-12', audience: 'owner', perWeek: 3 });
    expect(page.length).toBe(14);
    expect(new Set(page.map((slot) => slot.format))).toEqual(new Set(['image', 'carousel', 'reel']));
  });

  it('gives the same month the same plan, so a regenerated month does not shuffle', () => {
    const first = buildMonthPlan({ month: '2027-01', audience: 'guest' });
    const second = buildMonthPlan({ month: '2027-01', audience: 'guest' });
    expect(first).toEqual(second);
  });

  it('skips a day the owner closed', () => {
    const slots = buildMonthPlan({ month: '2026-12', audience: 'guest', skipDates: ['2026-12-01', '2026-12-06'] });
    expect(slots.some((slot) => slot.date === '2026-12-01')).toBe(false);
    expect(slots.some((slot) => slot.date === '2026-12-06')).toBe(false);
  });

  it('answers a market entry on every pain slot, and only guest-safe ones on a guest page', () => {
    const slots = buildMonthPlan({ month: '2026-12', audience: 'guest' });
    const painSlots = slots.filter((slot) => slot.pillar === 'pain');
    expect(painSlots.length).toBeGreaterThan(6);
    for (const slot of painSlots) {
      const entry = marketEntry(slot.painKey);
      expect(entry, `slot ${slot.date} has no market entry`).not.toBeNull();
      expect(entryFitsAudience(entry!, 'guest')).toBe(true);
    }
    // An owner-only complaint never reaches a guest page.
    expect(painSlots.some((slot) => slot.painKey === 'commission')).toBe(false);
    // A page run for AqarCode itself may use it.
    const ownerSlots = buildMonthPlan({ month: '2026-12', audience: 'owner' });
    expect(ownerSlots.some((slot) => slot.painKey === 'commission')).toBe(true);
  });

  it('does not repeat a pain until the list is used up', () => {
    const slots = buildMonthPlan({ month: '2026-12', audience: 'guest' });
    const keys = slots.filter((slot) => slot.pillar === 'pain').map((slot) => slot.painKey);
    const seen = new Set<string>();
    for (const key of keys) {
      if (!key) continue;
      if (seen.size < entriesForAudience('guest').filter((entry) => entry.kind === 'pain').length) {
        expect(seen.has(key), `${key} repeated before the list was used`).toBe(false);
      }
      seen.add(key);
    }
  });

  it('puts a slot’s time in the account’s own offset, summer and winter', () => {
    // Cairo is +02:00 in December and +03:00 in July; a fixed offset is an hour wrong half the year.
    expect(zoneOffsetMinutes('Africa/Cairo', '2026-12-03', '19:00')).toBe(120);
    expect(zoneOffsetMinutes('Africa/Cairo', '2026-07-03', '19:00')).toBe(180);
    expect(slotInstant('2026-12-03', '19:00', 'Africa/Cairo')).toBe('2026-12-03T17:00:00.000Z');
    expect(slotInstant('2026-07-03', '19:00', 'Africa/Cairo')).toBe('2026-07-03T16:00:00.000Z');
    expect(monthStart('2026-12')).toBe('2026-12-01');
    expect(monthStart('nope')).toBeNull();
  });
});

describe('the market library', () => {
  it('keeps a source for every entry, and an answer for every pain', () => {
    for (const entry of MARKET_ENTRIES) {
      expect(entry.source, entry.key).toMatch(/^https?:\/\//);
      expect(entry.title.length).toBeGreaterThan(10);
      expect(entry.answer.length).toBeGreaterThan(10);
    }
  });

  it('has an owner and a guest entry each, so neither page is left with nothing to say', () => {
    expect(entriesForAudience('guest').length).toBeGreaterThan(0);
    expect(entriesForAudience('owner').length).toBeGreaterThanOrEqual(entriesForAudience('guest').length);
  });
});
