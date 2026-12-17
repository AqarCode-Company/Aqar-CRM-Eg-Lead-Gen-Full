import { describe, expect, it } from 'vitest';
import { buildPostPrompt, parsePostDraft, unlistedNumbers } from './socialContent';
import { marketEntry } from './socialMarket';
import type { PlanSlot } from './socialPlan';

const slot: PlanSlot = {
  position: 0,
  date: '2026-12-01',
  time: '19:00',
  format: 'image',
  pillar: 'pain',
  audience: 'guest',
  painKey: 'checkout_repels',
};

const entry = marketEntry('checkout_repels')!;

function answer(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    painKey: 'checkout_repels',
    headline: 'الحجز في دقيقة',
    caption: 'اثنتا عشرة خانة وصفحة بتقع: ده سبب كفاية إن الضيف يسيب الحجز ويكمل من المنصة. صفحة حجز واحدة، خطوات أقل، ومختبرة على الموبايل قبل ما تنزل.',
    hashtags: ['#حجز_مباشر'],
    designBrief: { palette: 'كحلي وذهبي', layout: 'النص يمين والصورة شمال', overlayText: 'احجز في دقيقة', assetNote: 'صورة للوبي' },
    videoBrief: { hook: '', shots: [], onScreenText: [], voiceover: '', durationSeconds: 0 },
    ...overrides,
  });
}

describe('the writing prompt', () => {
  it('quotes the market entry with its source, and forbids an invented number', () => {
    const prompt = buildPostPrompt({
      platform: 'facebook_page',
      accountName: 'فندق الدهب',
      company: { nameAr: 'فندق الدهب', regionLabel: 'دهب', propertyType: 'فندق', roomCount: 24 },
      brandVoice: { tone: 'هادي', facts: ['على البحر مباشرة'], avoid: ['خصم'] },
      brief: { season: 'شتا', offers: ['ليلة ثالثة مجاناً'] },
      monthLabel: '2026-12',
      slot,
      entry,
    });
    expect(prompt.user).toContain(entry.quote);
    expect(prompt.user).toContain(entry.source);
    expect(prompt.user).toContain('على البحر مباشرة');
    expect(prompt.user).toContain('ليلة ثالثة مجاناً');
    expect(prompt.system).toContain('ممنوع تخترع رقماً');
    expect(prompt.user).toContain('"painKey": "checkout_repels"');
  });

  it('says plainly when a post is not answering a market entry', () => {
    const prompt = buildPostPrompt({
      platform: 'instagram_business',
      accountName: 'الصفحة',
      company: null,
      brandVoice: {},
      brief: {},
      monthLabel: '2026-12',
      slot: { ...slot, pillar: 'place', painKey: null },
      entry: null,
    });
    expect(prompt.user).toContain('مش مربوط بمشكلة');
    expect(prompt.user).toContain('"painKey": null');
  });
});

describe('what comes back', () => {
  it('accepts a complete post', () => {
    const result = parsePostDraft(answer(), slot, entry, 'ليلة ثالثة مجاناً');
    expect(result.ok).toBe(true);
    expect(result.draft?.caption).toContain('صفحة حجز');
    expect(result.draft?.designBrief.overlayText).toBe('احجز في دقيقة');
  });

  it('refuses a post that answered a different pain than the one it was given', () => {
    const result = parsePostDraft(answer({ painKey: 'commission' }), slot, entry, '');
    expect(result.ok).toBe(false);
    expect(result.code).toBe('wrong_pain');
  });

  it('refuses an invented pain on a slot that had none', () => {
    const result = parsePostDraft(answer({ painKey: 'commission' }), { ...slot, pillar: 'place', painKey: null }, null, '');
    expect(result.ok).toBe(false);
    expect(result.code).toBe('invented_pain');
  });

  it('refuses an image post with nothing to put on the image', () => {
    const result = parsePostDraft(
      answer({ designBrief: { palette: 'كحلي', layout: 'نص', overlayText: '', assetNote: 'صورة' } }),
      slot,
      entry,
      '',
    );
    expect(result.ok).toBe(false);
    expect(result.code).toBe('no_design');
  });

  it('refuses a reel with no hook', () => {
    const reel = { ...slot, format: 'reel' as const };
    const result = parsePostDraft(answer(), reel, entry, '');
    expect(result.ok).toBe(false);
    expect(result.code).toBe('no_video');
  });

  it('refuses a price nobody supplied', () => {
    const result = parsePostDraft(
      answer({ caption: 'الليلة بـ 1500 جنيه بس، واحجز من غير عمولة، وكمان فطار.' }),
      slot,
      entry,
      'ليلة ثالثة مجاناً',
    );
    expect(result.ok).toBe(false);
    expect(result.code).toBe('invented_number');
  });

  it('allows a price the owner did supply', () => {
    const result = parsePostDraft(
      answer({ caption: 'الليلة بـ 1500 جنيه بس في العرض، واحجز من غير عمولة.' }),
      slot,
      entry,
      'عرض الشهر: الليلة بـ 1500 جنيه',
    );
    expect(result.ok).toBe(true);
  });

  it('reads JSON inside a code fence, and refuses prose', () => {
    expect(parsePostDraft('```json\n' + answer() + '\n```', slot, entry, '').ok).toBe(true);
    expect(parsePostDraft('أكيد، دي فكرة البوست:', slot, entry, '').code).toBe('not_json');
  });

  it('finds numbers with a currency or a percentage, and not the year', () => {
    expect(unlistedNumbers('خصم 20% على الليلة', '')).toEqual(['20']);
    expect(unlistedNumbers('في شتاء 2026 كله', '')).toEqual([]);
  });
});
