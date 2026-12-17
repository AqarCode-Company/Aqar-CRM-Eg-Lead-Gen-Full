/** Meta allows free-form replies for this long after the customer's last inbound message. */
export const WINDOW_HOURS = 24;
/** A human replying inside this window silences the bot until the conversation is closed. */
export const HUMAN_ACTIVE_MINUTES = 30;

export function windowExpiry(lastInboundAt: Date | string | null): Date | null {
  if (!lastInboundAt) return null;
  const base = typeof lastInboundAt === 'string' ? new Date(lastInboundAt) : lastInboundAt;
  if (Number.isNaN(base.getTime())) return null;
  return new Date(base.getTime() + WINDOW_HOURS * 60 * 60 * 1000);
}

/** Inside the window a free-form reply is legal; outside it a template is required. */
export function replyMode(lastInboundAt: Date | string | null, now: Date = new Date()): 'free_form' | 'template' {
  const expiry = windowExpiry(lastInboundAt);
  if (!expiry) return 'template';
  return now.getTime() <= expiry.getTime() ? 'free_form' : 'template';
}

/** The six reasons a conversation goes to a human, in the order the document lists them. */
export const HANDOFF_RULES = [
  { code: 'asked_for_human', why: 'العميل طلب التكلم مع حد' },
  { code: 'price_or_discount', why: 'سأل عن سعر أو خصم أو تعاقد' },
  { code: 'complaint', why: 'شكوى أو كلام غاضب' },
  { code: 'low_confidence_twice', why: 'البوت مش لاقي إجابة واثقة مرتين ورا بعض' },
  { code: 'human_active', why: 'موظف رد في آخر ٣٠ دقيقة' },
  { code: 'out_of_scope', why: 'طلب خارج نطاق البوت' },
] as const;

export type HandoffCode = (typeof HANDOFF_RULES)[number]['code'];

const HUMAN_WORDS = ['موظف', 'حد بشري', 'اتكلم مع حد', 'أتكلم مع حد', 'مسؤول', 'human', 'agent', 'representative'];
const PRICE_WORDS = ['سعر', 'أسعار', 'اسعار', 'كام', 'بكام', 'خصم', 'تخفيض', 'عرض سعر', 'تعاقد', 'price', 'discount', 'quote', 'pricing', 'prices', 'how much', 'cost', 'costs', 'contract'];
const COMPLAINT_WORDS = ['شكوى', 'زعلان', 'مش راضي', 'سيء', 'وحش', 'مضايق', 'complaint', 'complaints', 'refund', 'استرجاع'];
const SCOPE_WORDS = ['محامي', 'قانوني', 'قضية', 'جهة رسمية', 'نيابة', 'شكوى رسمية', 'legal', 'lawsuit', 'police'];

/** Every price, discount and delivery promise the bot may never write. */
const FORBIDDEN = [
  /(?:[\p{N}]+[\p{N}.,٬٫]*\s*(?:جنيه|ج\.م|egp|ريال|sar|دولار|usd|\$)|(?:egp|sar|usd|\$)\s*\p{N})/iu,
  /(خصم|تخفيض|عرض خاص|discount|promo)/i,
  /(ضمان|مضمون|أرخص سعر|best price|guarantee)/i,
  /(توصيل|نسلم|هنسلم|delivery within)/i,
];

export function forbiddenClaim(text: string): string | null {
  const found = FORBIDDEN.find((pattern) => pattern.test(text));
  return found ? String(found) : null;
}

export interface HandoffInput {
  text: string;
  /** How many answers in a row the bot could not give with confidence, including this one. */
  lowConfidenceStreak: number;
  /** When a human last replied in this conversation, if ever. */
  lastHumanReplyAt?: Date | string | null;
  /** True when the draft carries a price, a discount or a delivery promise. */
  draftHasForbiddenClaim: boolean;
  now?: Date;
}

/** The first rule that fires, so the log names one reason rather than a pile. */
export function handoffReason(input: HandoffInput): HandoffCode | null {
  const text = (input.text ?? '').toLowerCase();
  const has = (word: string) => word.includes(' ') || /\p{Script=Arabic}/u.test(word)
    ? text.includes(word)
    : new RegExp(`\\b${word}\\b`, 'u').test(text);
  if (HUMAN_WORDS.some(has)) return 'asked_for_human';
  if (COMPLAINT_WORDS.some(has)) return 'complaint';
  if (SCOPE_WORDS.some(has)) return 'out_of_scope';
  if (PRICE_WORDS.some(has)) return 'price_or_discount';
  if (input.draftHasForbiddenClaim) return 'price_or_discount';
  if (input.lowConfidenceStreak >= 2) return 'low_confidence_twice';
  if (input.lastHumanReplyAt) {
    const at = typeof input.lastHumanReplyAt === 'string' ? new Date(input.lastHumanReplyAt) : input.lastHumanReplyAt;
    const now = input.now ?? new Date();
    if (!Number.isNaN(at.getTime()) && now.getTime() - at.getTime() <= HUMAN_ACTIVE_MINUTES * 60_000) {
      return 'human_active';
    }
  }
  return null;
}

export function handoffLabel(code: HandoffCode): string {
  return HANDOFF_RULES.find((rule) => rule.code === code)?.why ?? code;
}
