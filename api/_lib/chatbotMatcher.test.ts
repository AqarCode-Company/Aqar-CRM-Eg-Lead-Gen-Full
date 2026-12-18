import { describe, expect, it } from 'vitest';
import { matchChatbot, questionKey } from './chatbotMatcher.js';

const now = new Date('2026-12-17T14:00:00Z');
const answers = [
  { question: 'هل عندكم إدارة حسابات', answer: 'أيوه، بندير حسابات النشاط التجاري.' },
  { question: 'What services do you offer?', answer: 'We offer account management.' },
];
const decide = (text: string, other = {}) => matchChatbot({ text, answers, now, previousMisses: 0, ...other });

describe('deterministic tenant FAQ matcher', () => {
  it('normalizes punctuation, Arabic letter forms and diacritics, not meaning', () => {
    expect(questionKey('هَلْ عندكم إِدارة حسابات؟')).toBe('هل عندكم ادارة حسابات');
    expect(decide('هَلْ عندكم إِدارة حسابات؟')).toMatchObject({ kind: 'answer', reply: answers[0].answer });
    expect(decide('WHAT SERVICES do you offer?!')).toMatchObject({ kind: 'answer', reply: answers[1].answer });
    expect(decide('do you offer')).toMatchObject({ kind: 'clarify' });
    expect(decide('WHAT SERVICES do you offer?!', { answers: [] })).toMatchObject({ kind: 'clarify' });
  });
  it('never improvises or picks one answer from an ambiguous set', () => {
    expect(decide(answers[1].question, { answers: [...answers, { ...answers[1], answer: 'Other' }] })).toMatchObject({ kind: 'clarify' });
    expect(decide('something unrecognized', { previousMisses: 1 })).toMatchObject({ kind: 'handoff', reason: 'low_confidence_twice' });
    expect(decide(answers[1].question, { previousMisses: 1 })).toMatchObject({ kind: 'answer', lowConfidence: 0 });
  });
  it.each([
    ['please connect me to a human', 'asked_for_human'],
    ['هو بكام', 'price_or_discount'],
    ['How much does it cost?', 'price_or_discount'],
    ['refund please', 'complaint'],
    ['police report', 'out_of_scope'],
    ['!', 'out_of_scope'],
  ])('hands off %s with %s', (text, reason) => {
    expect(decide(text)).toMatchObject({ kind: 'handoff', reason });
  });
  it('does not send even configured prices or claims', () => {
    for (const answer of ['$450', '١٢٩٠٠ جنيه', 'EGP 12900', 'best price guaranteed', 'خصم خاص']) {
      expect(decide('Tell me about the site', { answers: [{ question: 'Tell me about the site', answer }] })).toMatchObject({ kind: 'handoff', reason: 'price_or_discount' });
    }
  });
  it('mutes after a human reply and while assigned, and honors explicit resumption', () => {
    expect(decide(answers[1].question, { lastHumanReplyAt: new Date('2026-12-17T13:50:00Z') })).toMatchObject({ kind: 'handoff', reason: 'human_active' });
    expect(decide(answers[1].question, { paused: true })).toMatchObject({ kind: 'hold', reason: 'already_handed_off' });
    expect(decide(answers[1].question, { lastHumanReplyAt: new Date('2026-12-17T13:29:00Z') })).toMatchObject({ kind: 'answer' });
  });
});
