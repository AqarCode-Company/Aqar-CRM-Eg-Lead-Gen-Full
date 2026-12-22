/**
 * The sending policy, as a pure function.
 *
 * Nothing here sends, stores or waits: given the moment, the recipient's timezone and what has
 * already happened, it answers one question — may this message go now, and if not, why not — and
 * when the window next opens. The queue uses it to decide, and the campaign screen uses it to show
 * the same answer before the owner approves anything, so the rule that allowed a message is the
 * rule the screen displayed.
 *
 * The rules:
 *   - 09:00 to 18:00 in the recipient's own local time, Sunday to Thursday by default, with the
 *     weekend resolved per country (Egypt and Saudi Arabia rest Friday and Saturday, the UAE
 *     Saturday and Sunday).
 *   - A warm-up ramp: 10 messages a day for the first week, then 25, never more than the cap.
 *   - One message per domain per day, and follow-ups at least three days apart.
 *   - A hard bounce pauses the campaign; a complaint or an unsubscribe suppresses the address for
 *     good and pauses the campaign; three soft bounces pause that domain.
 *   - No address gets the same step twice, and a reply ends every remaining step for that contact.
 *   - Spacing between sends is jittered, so the queue never looks like a metronome.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;

/** JS weekday numbers, 0 = Sunday. */
export const FRIDAY_SATURDAY = [5, 6];
export const SATURDAY_SUNDAY = [6, 0];

/** Countries whose rest days are not Friday and Saturday. Everything else uses the default. */
const COUNTRY_WEEKENDS: Record<string, number[]> = {
  EG: FRIDAY_SATURDAY,
  SA: FRIDAY_SATURDAY,
  AE: SATURDAY_SUNDAY,
};

export interface SendPolicySettings {
  /** Local wall clock, 24h, "HH:MM". The window is [start, end): 18:00 means the last minute is 17:59. */
  windowStart: string;
  windowEnd: string;
  weekendDays: number[];
  /** Warm-up: this many a day for the first `warmupDays` days of a campaign. */
  warmupDailyCap: number;
  steadyDailyCap: number;
  warmupDays: number;
  perDomainDailyCap: number;
  followUpMinDays: number;
  maxSoftBouncesPerDomain: number;
  /** Spacing between two sends, in seconds. */
  jitterMinSeconds: number;
  jitterMaxSeconds: number;
}

export const DEFAULT_SEND_POLICY: SendPolicySettings = {
  windowStart: '09:00',
  windowEnd: '18:00',
  weekendDays: FRIDAY_SATURDAY,
  warmupDailyCap: 10,
  steadyDailyCap: 25,
  warmupDays: 7,
  perDomainDailyCap: 1,
  followUpMinDays: 3,
  maxSoftBouncesPerDomain: 3,
  jitterMinSeconds: 45,
  jitterMaxSeconds: 240,
};

/** The rest days for a country, by ISO code. Egypt and Saudi Arabia rest Friday and Saturday. */
export function resolveWeekend(countryCode: string | null | undefined): number[] {
  const code = (countryCode ?? '').trim().toUpperCase();
  return COUNTRY_WEEKENDS[code] ?? FRIDAY_SATURDAY;
}

/** The timezone to judge a recipient's clock by: their city's, else their country's, else Cairo. */
export function resolveTimezone(cityTimezone?: string | null, countryTimezone?: string | null): string {
  const candidate = (cityTimezone || countryTimezone || '').trim();
  if (!candidate) return 'Africa/Cairo';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'Africa/Cairo';
  }
}

export interface LocalMoment {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** 0 = Sunday. */
  weekday: number;
  /** YYYY-MM-DD in the recipient's timezone, the key a daily cap counts against. */
  dayKey: string;
  minutes: number;
}

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** What the clock on the recipient's wall says at this instant. */
export function localMoment(instant: Date, timezone: string): LocalMoment {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
  }).formatToParts(instant);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const hour = Number(pick('hour')) % 24;
  const minute = Number(pick('minute'));
  const year = Number(pick('year'));
  const month = Number(pick('month'));
  const day = Number(pick('day'));
  const dayKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return {
    year,
    month,
    day,
    hour,
    minute,
    weekday: WEEKDAY_INDEX[pick('weekday')] ?? 0,
    dayKey,
    minutes: hour * 60 + minute,
  };
}

/** How far ahead of UTC the zone is at this instant, in minutes. */
function offsetMinutes(instant: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(pick('year'), pick('month') - 1, pick('day'), pick('hour') % 24, pick('minute'), pick('second'));
  return Math.round((asUtc - instant.getTime()) / 60000);
}

/** The instant at which the recipient's clock reads this wall time. */
export function zonedToInstant(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timezone: string,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  let offset = offsetMinutes(new Date(guess), timezone);
  let result = new Date(guess - offset * 60000);
  const settled = offsetMinutes(result, timezone);
  if (settled !== offset) {
    offset = settled;
    result = new Date(guess - offset * 60000);
  }
  return result;
}

function parseClock(value: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return 0;
  return (Number(match[1]) % 24) * 60 + (Number(match[2]) % 60);
}

/** Whether the recipient's clock is inside the sending window on a working day. */
export function windowState(
  instant: Date,
  timezone: string,
  settings: SendPolicySettings,
): { open: boolean; local: LocalMoment; reason: 'ok' | 'not_a_business_day' | 'outside_window' } {
  const local = localMoment(instant, timezone);
  if (settings.weekendDays.includes(local.weekday)) {
    return { open: false, local, reason: 'not_a_business_day' };
  }
  if (local.minutes < parseClock(settings.windowStart) || local.minutes >= parseClock(settings.windowEnd)) {
    return { open: false, local, reason: 'outside_window' };
  }
  return { open: true, local, reason: 'ok' };
}

/** The first moment at or after `from` when the window is open for this recipient. */
export function nextWindowOpen(from: Date, timezone: string, settings: SendPolicySettings): Date {
  const start = parseClock(settings.windowStart);
  const end = parseClock(settings.windowEnd);
  for (let dayOffset = 0; dayOffset <= 14; dayOffset += 1) {
    const probe = new Date(from.getTime() + dayOffset * DAY_MS);
    const local = localMoment(probe, timezone);
    if (settings.weekendDays.includes(local.weekday)) continue;
    const opens = zonedToInstant(local.year, local.month, local.day, Math.floor(start / 60), start % 60, timezone);
    const closes = zonedToInstant(local.year, local.month, local.day, Math.floor(end / 60), end % 60, timezone);
    if (from.getTime() < closes.getTime()) {
      return from.getTime() > opens.getTime() ? from : opens;
    }
  }
  return from;
}

/** The daily cap for a campaign on this day of its life: the warm-up ramp, then the steady cap. */
export function dailyCapFor(dayIndex: number, settings: SendPolicySettings): number {
  return dayIndex < settings.warmupDays ? settings.warmupDailyCap : settings.steadyDailyCap;
}

/** Days between two day keys in the recipient's own calendar. */
export function daysBetweenKeys(earlier: string, later: string): number {
  const toUtc = (key: string) => {
    const [year, month, day] = key.split('-').map(Number);
    return Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1);
  };
  return Math.round((toUtc(later) - toUtc(earlier)) / DAY_MS);
}

export type SendReason =
  | 'ok'
  | 'suppressed'
  | 'replied'
  | 'duplicate_step'
  | 'campaign_paused'
  | 'domain_paused'
  | 'not_a_business_day'
  | 'outside_window'
  | 'daily_cap'
  | 'domain_cap'
  | 'follow_up_gap';

export interface SendContext {
  now: Date;
  timezone: string;
  settings: SendPolicySettings;
  campaign: { startedAt: Date; paused: boolean; sentToday: number };
  domain: { domain: string; sentToday: number; softBounces: number };
  contact: {
    address: string;
    suppressed: boolean;
    replied: boolean;
    /** Day key of the last step sent to this contact, in their timezone. */
    lastStepDayKey: string | null;
    stepsSent: string[];
  };
  step: { id: string; followUp: boolean };
}

export interface SendDecision {
  allowed: boolean;
  reason: SendReason;
  /** The recipient's local wall clock and the zone it was read in, recorded on every send. */
  localTime: string;
  timezone: string;
  /** The rule that allowed or blocked this message, in words the campaign screen can show. */
  rule: string;
  nextAllowedAt: Date | null;
  remaining: { campaign: number; domain: number };
}

function describe(local: LocalMoment, timezone: string): string {
  const hh = String(local.hour).padStart(2, '0');
  const mm = String(local.minute).padStart(2, '0');
  return `${local.dayKey} ${hh}:${mm} (${timezone})`;
}

/**
 * May this step go to this contact now? Everything the answer depends on is passed in, so the same
 * call answers the same way for the queue and for the screen.
 */
export function evaluateSend(context: SendContext): SendDecision {
  const { now, timezone, settings, campaign, domain, contact, step } = context;
  const local = localMoment(now, timezone);
  const campaignCap = dailyCapFor(Math.floor((now.getTime() - campaign.startedAt.getTime()) / DAY_MS), settings);
  const remaining = {
    campaign: Math.max(0, campaignCap - campaign.sentToday),
    domain: Math.max(0, settings.perDomainDailyCap - domain.sentToday),
  };
  const base = {
    localTime: describe(local, timezone),
    timezone,
    remaining,
  };
  const deny = (reason: SendReason, rule: string, nextAllowedAt: Date | null = null): SendDecision => ({
    ...base,
    allowed: false,
    reason,
    rule,
    nextAllowedAt,
  });
  const allow = (rule: string): SendDecision => ({ ...base, allowed: true, reason: 'ok', rule, nextAllowedAt: null });

  if (contact.suppressed) return deny('suppressed', 'the address asked not to be contacted again');
  if (contact.replied) return deny('replied', 'the contact replied, which ends every remaining step');
  if (contact.stepsSent.includes(step.id)) return deny('duplicate_step', 'this step was already sent to this address');
  if (campaign.paused) return deny('campaign_paused', 'the campaign is paused');
  if (domain.softBounces >= settings.maxSoftBouncesPerDomain) {
    return deny('domain_paused', `${domain.domain} has ${domain.softBounces} soft bounces and is paused`);
  }
  const window = windowState(now, timezone, settings);
  if (!window.open) {
    return deny(
      window.reason,
      window.reason === 'not_a_business_day'
        ? 'the recipient rests today'
        : `outside the ${settings.windowStart} to ${settings.windowEnd} window in the recipient's local time`,
      nextWindowOpen(now, timezone, settings),
    );
  }
  if (remaining.campaign <= 0) {
    return deny('daily_cap', `the campaign has sent its ${campaignCap} for today`, nextWindowOpen(new Date(now.getTime() + DAY_MS), timezone, settings));
  }
  if (remaining.domain <= 0) {
    return deny('domain_cap', `${domain.domain} already received its message today`, nextWindowOpen(new Date(now.getTime() + DAY_MS), timezone, settings));
  }
  if (step.followUp && contact.lastStepDayKey) {
    const gap = daysBetweenKeys(contact.lastStepDayKey, local.dayKey);
    if (gap < settings.followUpMinDays) {
      const target = new Date(now.getTime() + (settings.followUpMinDays - gap) * DAY_MS);
      return deny('follow_up_gap', `a follow-up comes ${settings.followUpMinDays} days after the last one, ${gap} so far`, nextWindowOpen(target, timezone, settings));
    }
  }
  return allow(
    `inside the ${settings.windowStart}-${settings.windowEnd} window, ${remaining.campaign} left today for the campaign and ${remaining.domain} for ${domain.domain}`,
  );
}

/** How many of a list would go out now, and how many wait for the next window. */
export function previewQueue(
  steps: Array<{ context: SendContext }>,
): { allowed: number; waiting: number; blocked: number; firstReason: SendReason | null } {
  let allowed = 0;
  let waiting = 0;
  let blocked = 0;
  let firstReason: SendReason | null = null;
  for (const { context } of steps) {
    const decision = evaluateSend(context);
    if (decision.allowed) {
      allowed += 1;
      continue;
    }
    if (decision.reason === 'outside_window' || decision.reason === 'not_a_business_day' || decision.reason === 'daily_cap' || decision.reason === 'domain_cap' || decision.reason === 'follow_up_gap') {
      waiting += 1;
      firstReason = firstReason ?? decision.reason;
    } else {
      blocked += 1;
    }
  }
  return { allowed, waiting, blocked, firstReason };
}

/** The wait before the next send, jittered so a batch never leaves at even intervals. */
export function jitterDelayMs(random: () => number, settings: SendPolicySettings): number {
  const min = Math.max(0, settings.jitterMinSeconds);
  const max = Math.max(min, settings.jitterMaxSeconds);
  return Math.round((min + random() * (max - min)) * 1000);
}

const WEEKDAY_NAMES: Record<string, string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
};

const COUNTRY_NAMES: Record<string, Record<string, string>> = {
  en: { EG: 'Egypt', SA: 'Saudi Arabia', AE: 'the UAE' },
  ar: { EG: 'مصر', SA: 'السعودية', AE: 'الإمارات' },
};

/**
 * The campaign screen's policy line, before anything is approved. The numbers come from the same
 * settings the queue reads, and the sentence is written in the language the screen is in, because
 * this is the one line the owner has to read and trust before he presses approve.
 */
export function policyLine(
  settings: SendPolicySettings,
  countryCode: string,
  timezone: string,
  locale: 'ar' | 'en' = 'ar',
): string {
  const code = countryCode.toUpperCase();
  const names: Record<number, string> = WEEKDAY_NAMES[locale] ?? WEEKDAY_NAMES.en ?? {};
  const weekend = settings.weekendDays.map((day) => names[day] ?? String(day)).join(locale === 'ar' ? '، ' : ' and ');
  const country = COUNTRY_NAMES[locale]?.[code] ?? code;
  if (locale === 'ar') {
    return `الإرسال من ${settings.windowStart} إلى ${settings.windowEnd} بتوقيت ${timezone}: ${settings.warmupDailyCap} رسائل يومياً في أول ${settings.warmupDays} أيام، ثم ${settings.steadyDailyCap}. رسالة واحدة لكل نطاق يومياً، والمتابعة بعد ${settings.followUpMinDays} أيام على الأقل. ${country} تستريح ${weekend}. قوائم واتساب والمكالمات يعملها بنفسه.`;
  }
  return `Sends ${settings.windowStart}-${settings.windowEnd} ${timezone}: ${settings.warmupDailyCap} a day for the first ${settings.warmupDays} days, then ${settings.steadyDailyCap}. One message per domain a day, follow-ups ${settings.followUpMinDays} days apart. ${country} rests ${weekend}. WhatsApp and call lists are worklists you send yourself.`;
}
