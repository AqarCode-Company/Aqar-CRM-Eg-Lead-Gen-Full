/**
 * The writing: what the model is told, and what is accepted back.
 *
 * The prompt is built here, not in the service, so it can be read and tested as text: the market
 * entry is quoted with its source, the brand voice is the account's own, and the brief is the
 * owner's. The parser is strict for a reason - a post that comes back without the pain it was
 * supposed to answer, without a design brief, or with a price nobody gave it, is refused rather
 * than stored. A refused post leaves its slot unfilled, which is visible; a plausible post about
 * nothing is not.
 */
import type { MarketEntry } from './socialMarket.js';
import type { PlanSlot } from './socialPlan.js';

export interface BrandVoice {
  /** How the page speaks, in the owner's own words. */
  tone?: string;
  /** Who is reading: a guest deciding where to sleep, or an owner running the property. */
  audience?: string;
  /** Things the page never says: a promise it cannot keep, a competitor's name, a discount. */
  avoid?: string[];
  /** Facts the writer may use: the property, its area, what is included. */
  facts?: string[];
}

export interface MonthBrief {
  season?: string;
  offers?: string[];
  events?: string[];
  notes?: string;
}

export interface PostDraft {
  headline: string;
  caption: string;
  hashtags: string[];
  designBrief: {
    palette: string;
    layout: string;
    overlayText: string;
    assetNote: string;
  };
  videoBrief: {
    hook: string;
    shots: string[];
    onScreenText: string[];
    voiceover: string;
    durationSeconds: number;
  };
}

export interface PromptInput {
  platform: string;
  accountName: string;
  company: { nameAr?: string | null; nameEn?: string | null; regionLabel?: string | null; propertyType?: string | null; roomCount?: number | null } | null;
  brandVoice: BrandVoice;
  brief: MonthBrief;
  monthLabel: string;
  slot: PlanSlot;
  entry: MarketEntry | null;
}

const FORMAT_RULES: Record<string, string> = {
  image: 'صورة واحدة: نص قصير على الصورة، وكابشن من 2 إلى 4 سطور.',
  carousel: 'كاروسيل من 4 إلى 6 شرائح: كل شريحة فكرة واحدة، والأخيرة فيها الخطوة التالية.',
  reel: 'ريل من 15 إلى 30 ثانية: هوك في أول ثانيتين، مشاهد محددة، ونص على الشاشة.',
  story: 'ستوري واحدة: جملة واحدة وسؤال أو زر.',
  text: 'بوست نصي قصير من غير صورة.',
};

/** What the model is asked. Arabic, because the page is Arabic, and the owner reads it too. */
export function buildPostPrompt(input: PromptInput): { system: string; user: string } {
  const voice = input.brandVoice;
  const facts = (voice.facts ?? []).filter(Boolean);
  const avoid = (voice.avoid ?? []).filter(Boolean);
  const offers = (input.brief.offers ?? []).filter(Boolean);
  const events = (input.brief.events ?? []).filter(Boolean);

  const system = [
    'أنت كاتب محتوى عربي لمنشأة سياحية مصرية، بتكتب بصوت البراند اللي هيوصفلك، مش بصوت وكالة.',
    'قاعدة واحدة فوق كل حاجة: ممنوع تخترع رقماً. أي سعر أو نسبة أو عدد غرف أو موعد لازم يكون مكتوب في المعطيات اللي تحت. لو مش مكتوب، متكتبهوش.',
    'ممنوع تذكر اسم منافس أو منصة حجز بالاسم في الكابشن. تتكلم عن الفكرة، مش عن الشركة.',
    'ممنوع توعد بشيء غير موجود في المعطيات (ضمان، استرداد، خصم، تأكيد فوري) لو مش مذكور.',
    'اكتب عربي مصري طبيعي. ممنوع مبالغات تسويقية فاضية ("الأفضل في مصر"، "لا تفوت الفرصة").',
    'الرد لازم يكون JSON صحيح فقط، من غير أي كلام قبله أو بعده.',
  ].join('\n');

  const lines: string[] = [];
  lines.push(`المنصة: ${input.platform}`);
  lines.push(`اسم الصفحة: ${input.accountName}`);
  if (input.company) {
    const company = input.company;
    lines.push(
      `المنشأة: ${[company.nameAr ?? company.nameEn, company.propertyType, company.regionLabel]
        .filter(Boolean)
        .join(' · ')}${company.roomCount ? ` · ${company.roomCount} غرفة` : ''}`,
    );
  }
  lines.push(`الشهر: ${input.monthLabel}`);
  lines.push(`صوت البراند: ${voice.tone || 'هادي، عملي، بيتكلم مع الضيف كأنه صاحب المكان.'}`);
  lines.push(`القارئ: ${voice.audience || (input.slot.audience === 'guest' ? 'ضيف بيدور ينام فين' : 'صاحب منشأة بيدير المكان')}`);
  if (facts.length) lines.push(`حقائق مسموح استخدامها: ${facts.join(' · ')}`);
  if (avoid.length) lines.push(`ممنوع تقوله: ${avoid.join(' · ')}`);
  if (offers.length) lines.push(`عروض الشهر: ${offers.join(' · ')}`);
  if (events.length) lines.push(`مناسبات الشهر: ${events.join(' · ')}`);
  if (input.brief.season) lines.push(`الموسم: ${input.brief.season}`);
  if (input.brief.notes) lines.push(`ملاحظات: ${input.brief.notes}`);

  lines.push('');
  lines.push(`البوست المطلوب: ${input.slot.date} الساعة ${input.slot.time} — ${FORMAT_RULES[input.slot.format] ?? input.slot.format}`);
  lines.push(`نوع البوست: ${input.slot.pillar}`);

  if (input.entry) {
    lines.push('');
    lines.push('المشكلة أو الاحتياج اللي البوست ده بيجاوب عليه، بكلام السوق نفسه:');
    lines.push(`- ${input.entry.title}`);
    lines.push(`- «${input.entry.quote}»`);
    lines.push(`- المصدر: ${input.entry.source}`);
    lines.push(`- اللي عندنا بيعمله: ${input.entry.answer}`);
    lines.push(`- مفتاح المشكلة اللي لازم ترجعه زي ما هو: ${input.entry.key}`);
  } else {
    lines.push('البوست مش مربوط بمشكلة من قائمة السوق: اكتبه من نوع البوست ومن حقائق المكان.');
    lines.push('مفتاح المشكلة: null');
  }

  lines.push('');
  lines.push('رجّع JSON بالشكل ده بالظبط:');
  lines.push(
    JSON.stringify(
      {
        painKey: input.entry ? input.entry.key : null,
        headline: 'سطر واحد قصير',
        caption: 'نص البوست كامل',
        hashtags: ['#هاشتاج'],
        designBrief: {
          palette: 'لونان أو ثلاثة وأسماؤها',
          layout: 'وصف التكوين: فين النص وفين الصورة',
          overlayText: 'النص اللي يتحط على التصميم، 5 كلمات أو أقل',
          assetNote: 'الصورة أو الأصول المطلوبة من صاحب المكان',
        },
        videoBrief: {
          hook: 'أول ثانيتين',
          shots: ['مشهد', 'مشهد'],
          onScreenText: ['نص على الشاشة'],
          voiceover: 'التعليق الصوتي',
          durationSeconds: 20,
        },
      },
      null,
      2,
    ),
  );

  return { system, user: lines.join('\n') };
}

function stripFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced) return fenced[1].trim();
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first >= 0 && last > first) return trimmed.slice(first, last + 1);
  return trimmed;
}

function str(value: unknown, max = 2000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function strList(value: unknown, max = 12, each = 200): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => str(item, each)).filter(Boolean).slice(0, max);
}

export interface ParseResult {
  ok: boolean;
  draft?: PostDraft;
  painKey?: string | null;
  error?: string;
  code?: string;
}

/**
 * Read the model's answer. The refusals are the point:
 * - no caption, or a caption shorter than a sentence, is not a post;
 * - a slot that was given a pain must come back with that same pain, not a different one;
 * - an image or carousel must carry an overlay line, a reel a hook, or there is nothing to design;
 * - a price or a percentage that nobody supplied is refused, because that is the one thing a
 *   caption can say that costs the client money or trust.
 */
export function parsePostDraft(raw: string, slot: PlanSlot, entry: MarketEntry | null, suppliedText: string): ParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripFence(raw));
  } catch {
    return { ok: false, code: 'not_json', error: 'The model did not answer with JSON.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, code: 'not_object', error: 'The answer is not an object.' };
  }
  const value = parsed as Record<string, unknown>;

  const caption = str(value.caption, 4000);
  if (caption.length < 30) return { ok: false, code: 'no_caption', error: 'The post has no caption.' };

  const returnedKey = value.painKey === null || value.painKey === undefined ? null : str(value.painKey, 80);
  if (entry) {
    if (returnedKey !== entry.key) {
      return {
        ok: false,
        code: 'wrong_pain',
        error: `The post was for ${entry.key} and came back for ${returnedKey ?? 'nothing'}.`,
      };
    }
  } else if (returnedKey) {
    return { ok: false, code: 'invented_pain', error: 'The post claims a market pain that was not assigned.' };
  }

  const design = (value.designBrief ?? {}) as Record<string, unknown>;
  const video = (value.videoBrief ?? {}) as Record<string, unknown>;
  const designBrief = {
    palette: str(design.palette, 200),
    layout: str(design.layout, 400),
    overlayText: str(design.overlayText, 200),
    assetNote: str(design.assetNote, 400),
  };
  const videoBrief = {
    hook: str(video.hook, 300),
    shots: strList(video.shots, 10, 300),
    onScreenText: strList(video.onScreenText, 10, 200),
    voiceover: str(video.voiceover, 1200),
    durationSeconds: Math.max(0, Math.min(180, Number(video.durationSeconds) || 0)),
  };

  if ((slot.format === 'image' || slot.format === 'carousel') && !designBrief.overlayText) {
    return { ok: false, code: 'no_design', error: 'An image post came back without the line that goes on it.' };
  }
  if ((slot.format === 'reel' || slot.format === 'story') && !videoBrief.hook) {
    return { ok: false, code: 'no_video', error: 'A reel came back without a hook.' };
  }
  if (unlistedNumbers(caption, suppliedText).length > 0) {
    return {
      ok: false,
      code: 'invented_number',
      error: `The caption claims ${unlistedNumbers(caption, suppliedText).join(', ')} and nobody supplied it.`,
    };
  }

  return {
    ok: true,
    painKey: returnedKey,
    draft: {
      headline: str(value.headline, 200),
      caption,
      hashtags: strList(value.hashtags, 12, 60),
      designBrief,
      videoBrief,
    },
  };
}

/**
 * Numbers with a price or a percentage next to them that do not appear in what the owner supplied.
 * A price the brief carries is allowed; the same price invented for another month is not.
 */
export function unlistedNumbers(caption: string, suppliedText: string): string[] {
  const supplied = new Set((suppliedText.match(/\d[\d.,]*/g) ?? []).map((token) => token.replace(/[.,]+$/, '')));
  const found = caption.match(/\d[\d.,]*\s*(?:%|٪|جنيه|ج\.م|EGP|LE|دولار|USD)/giu) ?? [];
  return found
    .map((match) => match.replace(/[^\d.,]/g, '').replace(/[.,]+$/, ''))
    .filter((number) => number && !supplied.has(number));
}
