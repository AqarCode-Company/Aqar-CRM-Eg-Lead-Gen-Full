import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SEND_POLICY,
  dailyCapFor,
  evaluateSend,
  jitterDelayMs,
  localMoment,
  nextWindowOpen,
  policyLine,
  previewQueue,
  resolveTimezone,
  resolveWeekend,
  windowState,
  zonedToInstant,
  type SendContext,
  type SendPolicySettings,
} from './sendPolicy';

const CAIRO = 'Africa/Cairo';
const RIYADH = 'Asia/Riyadh';

/** A moment written as the recipient's wall clock, so the tests read like the rule. */
function at(timezone: string, iso: string): Date {
  const [date = '', clock = ''] = iso.split(' ');
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const [hour = 0, minute = 0] = clock.split(':').map(Number);
  return zonedToInstant(year, month, day, hour, minute, timezone);
}

function context(overrides: Partial<SendContext> = {}): SendContext {
  return {
    now: at(CAIRO, '2026-12-20 10:00'),
    timezone: CAIRO,
    settings: DEFAULT_SEND_POLICY,
    campaign: { startedAt: at(CAIRO, '2026-12-20 08:00'), paused: false, sentToday: 0 },
    domain: { domain: 'arayikresort.com', sentToday: 0, softBounces: 0 },
    contact: { address: 'info@arayikresort.com', suppressed: false, replied: false, lastStepDayKey: null, stepsSent: [] },
    step: { id: 'step-1', followUp: false },
    ...overrides,
  };
}

describe('the sending window', () => {
  it('opens at 09:00 and closes at 18:00 in the recipient local time', () => {
    expect(windowState(at(CAIRO, '2026-12-20 08:59'), CAIRO, DEFAULT_SEND_POLICY).reason).toBe('outside_window');
    expect(windowState(at(CAIRO, '2026-12-20 09:00'), CAIRO, DEFAULT_SEND_POLICY).open).toBe(true);
    expect(windowState(at(CAIRO, '2026-12-20 17:59'), CAIRO, DEFAULT_SEND_POLICY).open).toBe(true);
    expect(windowState(at(CAIRO, '2026-12-20 18:00'), CAIRO, DEFAULT_SEND_POLICY).reason).toBe('outside_window');
  });

  it('reads the clock where the recipient is, not where the sender is', () => {
    const instant = at(CAIRO, '2026-12-20 10:00');
    expect(localMoment(instant, CAIRO).hour).toBe(10);
    expect(localMoment(instant, RIYADH).hour).toBe(11);
    expect(localMoment(instant, 'UTC').hour).toBe(8);
  });

  it('stays correct across the summer time change', () => {
    for (const iso of ['2026-01-15 10:00', '2026-07-15 10:00', '2026-10-30 10:00']) {
      const moment = localMoment(at(CAIRO, iso), CAIRO);
      expect(`${moment.hour}:${String(moment.minute).padStart(2, '0')}`).toBe('10:00');
    }
  });

  it('moves to the next working morning when the window is shut', () => {
    // Friday 10:00 in Cairo is a rest day, so the next opening is Sunday 09:00.
    const next = nextWindowOpen(at(CAIRO, '2026-12-18 10:00'), CAIRO, DEFAULT_SEND_POLICY);
    expect(localMoment(next, CAIRO)).toMatchObject({ year: 2026, month: 12, day: 20, hour: 9, minute: 0 });
  });

  it('waits for the same day when the hour has not come yet', () => {
    const next = nextWindowOpen(at(CAIRO, '2026-12-20 07:30'), CAIRO, DEFAULT_SEND_POLICY);
    expect(localMoment(next, CAIRO)).toMatchObject({ day: 20, hour: 9, minute: 0 });
  });
});

describe('the weekend', () => {
  it('rests Friday and Saturday in Egypt and Saudi Arabia, Saturday and Sunday in the UAE', () => {
    expect(resolveWeekend('EG')).toEqual([5, 6]);
    expect(resolveWeekend('sa')).toEqual([5, 6]);
    expect(resolveWeekend('AE')).toEqual([6, 0]);
    expect(resolveWeekend('FR')).toEqual([5, 6]);
    expect(resolveWeekend(null)).toEqual([5, 6]);
  });

  it('refuses a rest day and allows the other five', () => {
    expect(windowState(at(CAIRO, '2026-12-18 10:00'), CAIRO, DEFAULT_SEND_POLICY).reason).toBe('not_a_business_day');
    expect(windowState(at(CAIRO, '2026-12-19 10:00'), CAIRO, DEFAULT_SEND_POLICY).reason).toBe('not_a_business_day');
    for (const iso of ['2026-12-20 10:00', '2026-12-21 10:00', '2026-12-22 10:00', '2026-12-23 10:00', '2026-12-24 10:00']) {
      expect(windowState(at(CAIRO, iso), CAIRO, DEFAULT_SEND_POLICY).open).toBe(true);
    }
  });

  it('follows the country weekend it is given', () => {
    const uae: SendPolicySettings = { ...DEFAULT_SEND_POLICY, weekendDays: resolveWeekend('AE') };
    expect(windowState(at('Asia/Dubai', '2026-12-20 10:00'), 'Asia/Dubai', uae).reason).toBe('not_a_business_day');
    expect(windowState(at('Asia/Dubai', '2026-12-21 10:00'), 'Asia/Dubai', uae).open).toBe(true);
  });

  it('falls back to Cairo for a zone it does not recognise', () => {
    expect(resolveTimezone(null, null)).toBe(CAIRO);
    expect(resolveTimezone('Mars/Olympus', null)).toBe(CAIRO);
    expect(resolveTimezone('Asia/Riyadh', null)).toBe('Asia/Riyadh');
  });
});

describe('the warm-up ramp', () => {
  it('is 10 a day for the first week, then 25', () => {
    expect(dailyCapFor(0, DEFAULT_SEND_POLICY)).toBe(10);
    expect(dailyCapFor(6, DEFAULT_SEND_POLICY)).toBe(10);
    expect(dailyCapFor(7, DEFAULT_SEND_POLICY)).toBe(25);
    expect(dailyCapFor(400, DEFAULT_SEND_POLICY)).toBe(25);
  });

  it('never sends past the day it is on', () => {
    const day1 = context({ campaign: { startedAt: at(CAIRO, '2026-12-20 08:00'), paused: false, sentToday: 10 } });
    const decision = evaluateSend(day1);
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('daily_cap');
    expect(decision.rule).toContain('10');
    expect(decision.nextAllowedAt).not.toBeNull();
  });

  it('raises the cap once the campaign is a week old', () => {
    const startedAt = at(CAIRO, '2026-12-13 08:00');
    const decision = evaluateSend(
      context({ now: at(CAIRO, '2026-12-20 10:00'), campaign: { startedAt, paused: false, sentToday: 10 } }),
    );
    expect(decision.allowed).toBe(true);
    expect(decision.remaining.campaign).toBe(15);
  });
});

describe('what stops a message', () => {
  it('allows a first message inside the window', () => {
    const decision = evaluateSend(context());
    expect(decision.allowed).toBe(true);
    expect(decision.rule).toContain('09:00-18:00');
    expect(decision.localTime).toContain('2026-12-20 10:00');
    expect(decision.timezone).toBe(CAIRO);
  });

  it('refuses an address that unsubscribed or complained, for good', () => {
    const decision = evaluateSend(context({ contact: { ...context().contact, suppressed: true } }));
    expect(decision.reason).toBe('suppressed');
    expect(decision.allowed).toBe(false);
  });

  it('ends every remaining step once the contact replies', () => {
    expect(evaluateSend(context({ contact: { ...context().contact, replied: true } })).reason).toBe('replied');
  });

  it('never sends the same step to the same address twice', () => {
    const decision = evaluateSend(context({ contact: { ...context().contact, stepsSent: ['step-1'] } }));
    expect(decision.reason).toBe('duplicate_step');
  });

  it('stops when the campaign is paused', () => {
    expect(evaluateSend(context({ campaign: { ...context().campaign, paused: true } })).reason).toBe('campaign_paused');
  });

  it('pauses a domain after three soft bounces', () => {
    const two = context({ domain: { domain: 'x.example', sentToday: 0, softBounces: 2 } });
    expect(evaluateSend(two).allowed).toBe(true);
    const three = context({ domain: { domain: 'x.example', sentToday: 0, softBounces: 3 } });
    expect(evaluateSend(three).reason).toBe('domain_paused');
  });

  it('allows one message per domain a day', () => {
    const used = context({ domain: { domain: 'x.example', sentToday: 1, softBounces: 0 } });
    const decision = evaluateSend(used);
    expect(decision.reason).toBe('domain_cap');
    expect(decision.remaining.domain).toBe(0);
  });

  it('keeps follow-ups three days apart', () => {
    const base = context({
      now: at(CAIRO, '2026-12-22 10:00'),
      step: { id: 'step-2', followUp: true },
      contact: { ...context().contact, lastStepDayKey: '2026-12-20' },
    });
    const tooSoon = evaluateSend(base);
    expect(tooSoon.reason).toBe('follow_up_gap');
    expect(tooSoon.nextAllowedAt).not.toBeNull();
    const ready = evaluateSend({ ...base, now: at(CAIRO, '2026-12-23 10:00') });
    expect(ready.allowed).toBe(true);
  });

  it('counts the gap in the recipient calendar, not in hours', () => {
    const lateEvening = evaluateSend(
      context({
        now: at(CAIRO, '2026-12-22 09:05'),
        step: { id: 'step-2', followUp: true },
        contact: { ...context().contact, lastStepDayKey: '2026-12-19' },
      }),
    );
    expect(lateEvening.allowed).toBe(true);
  });

  it('puts a permanent block ahead of the window', () => {
    const outOfHours = context({
      now: at(CAIRO, '2026-12-20 23:00'),
      contact: { ...context().contact, suppressed: true },
    });
    expect(evaluateSend(outOfHours).reason).toBe('suppressed');
  });
});

describe('spacing and the screen', () => {
  it('jitters between the two bounds', () => {
    const settings: SendPolicySettings = { ...DEFAULT_SEND_POLICY, jitterMinSeconds: 45, jitterMaxSeconds: 240 };
    expect(jitterDelayMs(() => 0, settings)).toBe(45_000);
    expect(jitterDelayMs(() => 1, settings)).toBe(240_000);
    const middle = jitterDelayMs(() => 0.5, settings);
    expect(middle).toBeGreaterThan(45_000);
    expect(middle).toBeLessThan(240_000);
  });

  it('counts what can go now and what waits', () => {
    const ready = context();
    const outOfHours = context({ now: at(CAIRO, '2026-12-20 20:00') });
    const suppressed = context({ contact: { ...context().contact, suppressed: true } });
    const preview = previewQueue([{ context: ready }, { context: outOfHours }, { context: suppressed }]);
    expect(preview).toEqual({ allowed: 1, waiting: 1, blocked: 1, firstReason: 'outside_window' });
  });

  it('states the policy in one line, including the weekend and the hand-sent channels', () => {
    const line = policyLine(DEFAULT_SEND_POLICY, 'SA', 'Asia/Riyadh', 'en');
    expect(line).toContain('09:00-18:00 Asia/Riyadh');
    expect(line).toContain('10 a day for the first 7 days, then 25');
    expect(line).toContain('Saudi Arabia rests Friday and Saturday');
    expect(line).toContain('WhatsApp and call lists are worklists you send yourself');
  });

  it('says the same rule in Arabic, with the numbers unchanged', () => {
    const line = policyLine(DEFAULT_SEND_POLICY, 'SA', 'Asia/Riyadh', 'ar');
    expect(line).toContain('من 09:00 إلى 18:00 بتوقيت Asia/Riyadh');
    expect(line).toContain('10 رسائل يومياً في أول 7 أيام، ثم 25');
    expect(line).toContain('السعودية تستريح الجمعة، السبت');
    expect(line).toContain('قوائم واتساب والمكالمات يعملها بنفسه');
  });

  it('follows the country weekend in the sentence as well as the rule', () => {
    const uae = { ...DEFAULT_SEND_POLICY, weekendDays: resolveWeekend('AE') };
    expect(policyLine(uae, 'AE', 'Asia/Dubai', 'ar')).toContain('الإمارات تستريح السبت، الأحد');
  });
});
