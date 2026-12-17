/**
 * The calendar half of channel sync: the part that needs no partner account.
 *
 * Booking.com and Airbnb both let a property publish and read an iCalendar feed. That is the
 * only channel sync a small hotel can switch on today without a partner agreement, so this
 * module is built around it: read the feeds the listings already expose, keep one picture of
 * which nights are taken, and publish our own feed so a night sold on the phone blocks the
 * channels.
 *
 * Everything here is pure: text in, values out. The database rows and the HTTP calls sit
 * above it, so the rules that decide "is this night free" are testable without either.
 */

export type DateRange = { start: string; end: string };

/** A parsed event: all-day events carry dates, timed ones keep their instants. */
export type CalendarEvent = {
  uid: string;
  start: string;
  end: string;
  summary: string | null;
  allDay: boolean;
};

const DATE = /^(\d{4})(\d{2})(\d{2})$/;
const DATE_TIME = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/;

/** `20260117` or `20260117T140000Z` as an ISO string, or null when it is neither. */
export function parseIcsDate(value: string): { iso: string; allDay: boolean } | null {
  const text = value.trim();
  const date = DATE.exec(text);
  if (date) {
    const [, y, m, d] = date;
    return { iso: `${y}-${m}-${d}`, allDay: true };
  }
  const stamp = DATE_TIME.exec(text);
  if (stamp) {
    const [, y, m, d, hh, mm, ss, z] = stamp;
    return { iso: `${y}-${m}-${d}T${hh}:${mm}:${ss}${z ? 'Z' : ''}`, allDay: false };
  }
  return null;
}

/** Unfold the long lines iCalendar wraps at 75 octets, then split into logical lines. */
function unfold(text: string): string[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (const line of lines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && out.length > 0) {
      out[out.length - 1] += line.slice(1);
    } else {
      out.push(line);
    }
  }
  return out;
}

/** The name and value of a property line, ignoring its parameters. */
function propertyValue(line: string): { name: string; value: string } | null {
  const colon = line.indexOf(':');
  if (colon <= 0) return null;
  const left = line.slice(0, colon);
  const name = left.split(';')[0] ?? '';
  return { name: name.toUpperCase(), value: line.slice(colon + 1) };
}

/**
 * Read the events out of an iCalendar feed.
 *
 * A feed we cannot parse returns an empty list rather than throwing: a broken feed from one
 * channel must not take the whole sync down, and the caller records the feed as failed.
 */
export function parseIcs(text: string): CalendarEvent[] {
  if (!/BEGIN:VCALENDAR/i.test(text)) return [];
  const events: CalendarEvent[] = [];
  let current: Partial<CalendarEvent> | null = null;

  for (const line of unfold(text)) {
    const trimmed = line.trim();
    const upper = trimmed.toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      current = {};
      continue;
    }
    if (upper === 'END:VEVENT') {
      if (current?.start && current.end) {
        events.push({
          uid: current.uid ?? `${current.start}-${current.end}`,
          start: current.start,
          end: current.end,
          summary: current.summary ?? null,
          allDay: current.allDay ?? true,
        });
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const property = propertyValue(trimmed);
    if (!property) continue;
    if (property.name === 'UID') current.uid = property.value.trim();
    if (property.name === 'SUMMARY') current.summary = property.value.trim() || null;
    if (property.name === 'DTSTART' || property.name === 'DTEND') {
      const parsed = parseIcsDate(property.value);
      if (!parsed) continue;
      if (property.name === 'DTSTART') {
        current.start = parsed.iso;
        current.allDay = parsed.allDay;
      } else {
        current.end = parsed.iso;
      }
    }
  }
  return events;
}

/** The calendar-day part of an ISO string, which is all a night count needs. */
export function dayOf(iso: string): string {
  return iso.slice(0, 10);
}

/** A night is the day a stay starts on; a stay from the 3rd to the 6th holds 3, 4 and 5. */
export function nightsOf(range: DateRange): string[] {
  const start = new Date(`${dayOf(range.start)}T00:00:00Z`);
  const end = new Date(`${dayOf(range.end)}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];
  const nights: string[] = [];
  for (let cursor = start; cursor < end; cursor = new Date(cursor.getTime() + 86_400_000)) {
    nights.push(cursor.toISOString().slice(0, 10));
  }
  return nights;
}

/** Every night held by any of the ranges, deduplicated and sorted. */
export function busyNights(ranges: readonly DateRange[]): string[] {
  const set = new Set<string>();
  for (const range of ranges) for (const night of nightsOf(range)) set.add(night);
  return [...set].sort();
}

/**
 * Whether a requested stay can be taken, given the nights already held.
 *
 * The check is on nights, not on dates: a booking that starts the day another ends is fine,
 * which is what every channel expects.
 */
export function canTake(range: DateRange, busy: readonly string[]): boolean {
  const held = new Set(busy);
  return nightsOf(range).every((night) => !held.has(night));
}

/** What a new feed brings that we did not have, and what it dropped, by night. */
export function reconcile(
  known: readonly string[],
  incoming: readonly string[],
): { added: string[]; removed: string[] } {
  const before = new Set(known);
  const after = new Set(incoming);
  return {
    added: [...after].filter((night) => !before.has(night)).sort(),
    removed: [...before].filter((night) => !after.has(night)).sort(),
  };
}

/** `2026-01-17` as `20260117`, the form an iCalendar feed writes. */
export function icsDate(day: string): string {
  return day.replace(/-/g, '');
}

/**
 * Our own feed: one all-day event per contiguous block of taken nights.
 *
 * Contiguous nights are merged so a month of bookings is a handful of events rather than
 * thirty, and the end date is the morning after the last night, which is how a channel reads
 * a departure.
 */
export function toIcs(nights: readonly string[], options: { name: string; now?: Date }): string {
  const sorted = [...new Set(nights)].sort();
  const blocks: DateRange[] = [];
  for (const night of sorted) {
    const last = blocks[blocks.length - 1];
    if (last) {
      const lastEnd = new Date(`${last.end}T00:00:00Z`);
      const thisDay = new Date(`${night}T00:00:00Z`);
      if (lastEnd.getTime() === thisDay.getTime()) {
        last.end = new Date(thisDay.getTime() + 86_400_000).toISOString().slice(0, 10);
        continue;
      }
    }
    blocks.push({
      start: night,
      end: new Date(new Date(`${night}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10),
    });
  }

  const stamp = (options.now ?? new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AqarCode//Channel sync//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${options.name}`,
  ];
  for (const block of blocks) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${icsDate(block.start)}-${icsDate(block.end)}@aqarcode`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(block.start)}`,
      `DTEND;VALUE=DATE:${icsDate(block.end)}`,
      'SUMMARY:Not available',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
