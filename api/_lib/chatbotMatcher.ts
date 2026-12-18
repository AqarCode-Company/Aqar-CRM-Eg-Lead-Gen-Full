import { forbiddenClaim, handoffReason, type HandoffCode } from './channelPolicy.js';

export interface FaqAnswer { question: string; answer: string }
export type BotDecision =
  | { kind: 'answer' | 'clarify'; lowConfidence: number; reply: string }
  | { kind: 'handoff' | 'hold'; lowConfidence: number; reason: HandoffCode | 'already_handed_off' };

/** Match whole queries only. Do not infer intent from partial words or improvise a response. */
export function questionKey(text: string): string {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function matchChatbot(input: {
  text: string;
  answers: readonly FaqAnswer[];
  previousMisses: number;
  paused?: boolean;
  lastHumanReplyAt?: Date | string | null;
  now: Date;
}): BotDecision {
  const key = questionKey(input.text);
  if (input.paused) return { kind: 'hold', reason: 'already_handed_off', lowConfidence: 0 };
  const candidates = key ? input.answers.filter((faq) => questionKey(faq.question) === key) : [];
  const found = candidates.length === 1 ? candidates[0].answer.trim() : '';
  const lowConfidence = found ? 0 : Math.min(2, Math.max(0, input.previousMisses) + 1);
  const policy = handoffReason({
    text: key,
    lowConfidenceStreak: lowConfidence,
    lastHumanReplyAt: input.lastHumanReplyAt,
    draftHasForbiddenClaim: Boolean(forbiddenClaim(found)),
    now: input.now,
  });
  if (policy) return { kind: 'handoff', reason: policy, lowConfidence };
  if (!key) return { kind: 'handoff', reason: 'out_of_scope', lowConfidence };
  if (found) return { kind: 'answer', reply: found, lowConfidence };
  return {
    kind: 'clarify', lowConfidence,
    reply: /\p{Script=Arabic}/u.test(key)
      ? 'ممكن توضّح سؤالك وتقول لنا اسم الخدمة اللي بتسأل عنها؟'
      : 'Could you clarify your question and tell us which service you mean?',
  };
}
