/**
 * The month's plan: which day, which format, and which pain each post answers.
 *
 * This is arithmetic, not a model call. The plan is decided here so that the shape of a month is
 * the same every time it is asked for, it can be tested without a network, and the model is only
 * ever asked to write the words for a slot that already exists. If the model fails, the month is
 * still there, half written, with the slots that remain to fill.
 *
 * Times are the account's local wall clock. Egypt's week starts on Sunday, so the cadence does.
 */
import { entriesForAudience, type MarketEntry } from './socialMarket.js';

export type PostFormat = 'image' | 'carousel' | 'reel' | 'story' | 'text';
export type PostPillar = 'pain' | 'place' | 'proof' | 'offer' | 'faq' | 'behind';
export type PostAudience = 'guest' | 'owner';

export interface PlanSlot {
  position: number;
  /** yyyy-mm-dd */
  date: string;
  /** HH:MM, local to the account. */
  time: string;
  format: PostFormat;
  pillar: PostPillar;
  audience: PostAudience;
  /** The market entry this slot answers, when the pillar is a pain or a need. */
  painKey: string | null;
}

export interface PlanInput {
  /** yyyy-mm, the month being planned. */
  month: string;
  audience: PostAudience;
  /** Posts per week. Instagram carries four; a page carries three. */
  perWeek?: number;
  /** Extra days to skip, yyyy-mm-dd: a closed week, a holiday, a blackout the owner asked for. */
  skipDates?: string[];
}

/** Sunday, Tuesday, Thursday, Saturday: the week's spine, in the order it arrives. */
const WEEK = [
  { weekday: 0, time: '19:00', format: 'image' as PostFormat },
  { weekday: 2, time: '13:00', format: 'carousel' as PostFormat },
  { weekday: 4, time: '20:00', format: 'reel' as PostFormat },
  { weekday: 6, time: '11:00', format: 'story' as PostFormat },
];

/**
 * The pillars, in the order they repeat. A month is mostly answering pains, because that is what
 * the market actually pays for; the rest keeps the page from being a complaint column.
 */
const PILLARS: PostPillar[] = ['pain', 'place', 'pain', 'proof', 'pain', 'offer', 'faq', 'behind'];

const MONTH_PATTERN = /^(\d{4})-(\d{2})$/;

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** Days in the month, and the weekday of the first, without a timezone in the arithmetic. */
export function monthDays(month: string): { year: number; monthIndex: number; days: number; firstWeekday: number } | null {
  const match = MONTH_PATTERN.exec(month.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) return null;
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const next = new Date(Date.UTC(year, monthIndex + 1, 1));
  const days = Math.round((next.getTime() - first.getTime()) / 86_400_000);
  return { year, monthIndex, days, firstWeekday: first.getUTCDay() };
}

/**
 * Build the month. Deterministic: the same month, audience and cadence give the same slots, so a
 * regenerated plan does not shuffle under the owner's feet.
 */
export function buildMonthPlan(input: PlanInput): PlanSlot[] {
  const shape = monthDays(input.month);
  if (!shape) return [];
  const perWeek = Math.max(1, Math.min(7, Math.round(input.perWeek ?? (input.audience === 'guest' ? 4 : 3))));
  const spine = WEEK.slice(0, perWeek);
  const skip = new Set((input.skipDates ?? []).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)));

  // The entries this page may use, pains first: a need is a weaker hook than a pain.
  const pool = entriesForAudience(input.audience).slice().sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === 'pain' ? -1 : 1;
    return 0;
  });
  const pains = pool.filter((entry) => entry.kind === 'pain');
  const needs = pool.filter((entry) => entry.kind === 'need');

  const slots: PlanSlot[] = [];
  let painCursor = 0;
  let needCursor = 0;

  for (let day = 1; day <= shape.days; day += 1) {
    const date = `${shape.year}-${pad(shape.monthIndex + 1)}-${pad(day)}`;
    if (skip.has(date)) continue;
    const weekday = new Date(Date.UTC(shape.year, shape.monthIndex, day)).getUTCDay();
    const rule = spine.find((entry) => entry.weekday === weekday);
    if (!rule) continue;

    const position = slots.length;
    const pillar = PILLARS[position % PILLARS.length];
    // Every third answer to a pain is a need instead, so the month covers both lists in the
    // workbook rather than quoting the same eleven complaints for thirty days.
    let entry: MarketEntry | null = null;
    if (pillar === 'pain') {
      const useNeed = pains.length > 0 && position > 0 && position % 9 === 6 && needs.length > 0;
      if (useNeed) {
        entry = needs[needCursor % needs.length];
        needCursor += 1;
      } else if (pains.length > 0) {
        entry = pains[painCursor % pains.length];
        painCursor += 1;
      }
    }

    slots.push({
      position,
      date,
      time: rule.time,
      format: rule.format,
      pillar,
      audience: input.audience,
      painKey: entry ? entry.key : null,
    });
  }

  return slots;
}

/**
 * The offset a zone is on at a local wall clock, in minutes east of UTC.
 *
 * Cairo is +02:00 in winter and +03:00 in summer, so a hardcoded offset puts a 19:00 post an hour
 * out for half the year. The zone is asked rather than assumed.
 */
export function zoneOffsetMinutes(timezone: string, date: string, time: string): number {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const guess = Date.UTC(year, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0);
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(new Date(guess));
    const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const asZone = Date.UTC(read('year'), read('month') - 1, read('day'), read('hour') % 24, read('minute'));
    return Math.round((asZone - guess) / 60_000);
  } catch {
    return 120;
  }
}

/** The local timestamp a slot becomes, as an ISO string, in the account's own zone. */
export function slotInstant(date: string, time: string, timezone = 'Africa/Cairo'): string {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const utc =
    Date.UTC(year, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0) - zoneOffsetMinutes(timezone, date, time) * 60_000;
  return new Date(utc).toISOString();
}

/** The month a date falls in, as the calendar stores it: the first day. */
export function monthStart(month: string): string | null {
  const shape = monthDays(month);
  if (!shape) return null;
  return `${shape.year}-${pad(shape.monthIndex + 1)}-01`;
}
