import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import {
  HANDOFF_RULES,
  WINDOW_HOURS,
  forbiddenClaim,
  handoffReason,
  readWhatsappPayload,
  replyMode,
  windowExpiry,
} from './channels';
import { handleMetaWebhook } from './socialWebhooks';

/**
 * The three things that fail silently: the 24-hour window, the handoff rules, and the payload shape
 * that decides which channel a message belongs to. Each is a pure function so it can be pinned here.
 */
describe('the 24-hour window', () => {
  const last = new Date('2026-12-17T10:00:00Z');

  it('expires exactly 24 hours after the customer last wrote', () => {
    expect(windowExpiry(last)?.toISOString()).toBe('2026-12-18T10:00:00.000Z');
    expect(WINDOW_HOURS).toBe(24);
  });

  it('allows a free-form reply inside it and demands a template outside it', () => {
    expect(replyMode(last, new Date('2026-12-18T09:59:00Z'))).toBe('free_form');
    expect(replyMode(last, new Date('2026-12-18T10:00:00Z'))).toBe('free_form');
    expect(replyMode(last, new Date('2026-12-18T10:00:01Z'))).toBe('template');
  });

  it('treats a conversation with no inbound message as outside the window', () => {
    expect(replyMode(null)).toBe('template');
    expect(windowExpiry(null)).toBeNull();
  });
});

describe('the handoff rules', () => {
  const base = { text: 'عايز أعرف مواعيد الفطار', lowConfidenceStreak: 0, draftHasForbiddenClaim: false };

  it('has six rules, each with a reason to log', () => {
    expect(HANDOFF_RULES).toHaveLength(6);
    for (const rule of HANDOFF_RULES) expect(rule.why.length).toBeGreaterThan(5);
  });

  it('hands over when the customer asks for a person', () => {
    expect(handoffReason({ ...base, text: 'ممكن أتكلم مع حد من الفريق؟' })).toBe('asked_for_human');
  });

  it('hands over on a price or a discount question', () => {
    expect(handoffReason({ ...base, text: 'بكام الليلة؟' })).toBe('price_or_discount');
    expect(handoffReason({ ...base, text: 'فيه خصم؟' })).toBe('price_or_discount');
    expect(handoffReason({ ...base, text: 'تمام', draftHasForbiddenClaim: true })).toBe('price_or_discount');
  });

  it('hands over on a complaint before anything else', () => {
    expect(handoffReason({ ...base, text: 'أنا مش راضي عن الخدمة' })).toBe('complaint');
  });

  it('hands over after two low-confidence answers in a row', () => {
    expect(handoffReason({ ...base, lowConfidenceStreak: 1 })).toBeNull();
    expect(handoffReason({ ...base, lowConfidenceStreak: 2 })).toBe('low_confidence_twice');
  });

  it('stays quiet while a human is active in the conversation', () => {
    const now = new Date('2026-12-17T10:00:00Z');
    expect(handoffReason({ ...base, lastHumanReplyAt: new Date('2026-12-17T09:45:00Z'), now })).toBe('human_active');
    expect(handoffReason({ ...base, lastHumanReplyAt: new Date('2026-12-17T09:00:00Z'), now })).toBeNull();
  });

  it('hands over anything out of scope', () => {
    expect(handoffReason({ ...base, text: 'هرفع قضية ومحتاج محامي' })).toBe('out_of_scope');
  });

  it('answers a plain question with no handoff', () => {
    expect(handoffReason(base)).toBeNull();
  });
});

describe('what the bot may never write', () => {
  it('catches a price, a discount and a delivery promise', () => {
    expect(forbiddenClaim('الليلة بـ 1200 جنيه')).toBeTruthy();
    expect(forbiddenClaim('عندنا خصم 10%')).toBeTruthy();
    expect(forbiddenClaim('التوصيل خلال ساعة')).toBeTruthy();
    expect(forbiddenClaim('الغرفة متاحة بكرة الفطار من 7 لـ 10')).toBeNull();
  });
});

describe('reading a WhatsApp payload', () => {
  const payload = {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'waba-1',
        changes: [
          {
            value: {
              metadata: { phone_number_id: '1234567890', display_phone_number: '201000000000' },
              contacts: [{ profile: { name: 'أحمد' }, wa_id: '201111111111' }],
              messages: [
                { id: 'wamid.A', from: '201111111111', timestamp: '1766000000', type: 'text', text: { body: 'السلام عليكم' } },
                { id: 'wamid.B', from: '201111111111', timestamp: '1766000060', type: 'image', image: { id: 'media-1', mime_type: 'image/jpeg' } },
              ],
              statuses: [{ id: 'wamid.C', recipient_id: '201111111111', status: 'read', timestamp: '1766000100' }],
            },
          },
        ],
      },
    ],
  };

  it('reads the message, its media and the number it arrived on', () => {
    const parsed = readWhatsappPayload(payload);
    expect(parsed.messages).toHaveLength(2);
    expect(parsed.messages[0]).toMatchObject({
      waMessageId: 'wamid.A',
      phoneNumberId: '1234567890',
      from: '201111111111',
      text: 'السلام عليكم',
      profileName: 'أحمد',
    });
    expect(parsed.messages[1].mediaId).toBe('media-1');
    expect(parsed.messages[1].mediaMime).toBe('image/jpeg');
    expect(parsed.statuses[0]).toMatchObject({ waMessageId: 'wamid.C', status: 'read' });
  });

  it('ignores a payload with nothing in it', () => {
    expect(readWhatsappPayload({}).messages).toHaveLength(0);
    expect(readWhatsappPayload(null).statuses).toHaveLength(0);
  });
});

describe('the webhook routes by payload shape, after the signature', () => {
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

  it('refuses a WhatsApp body that is not signed', async () => {
    process.env.META_APP_SECRET = 'secret';
    const result = await handleMetaWebhook({ method: 'POST', query: {}, rawBody: body, headers: {} });
    expect(result.status).toBe(401);
  });

  it('takes a signed WhatsApp body down the WhatsApp path', async () => {
    process.env.META_APP_SECRET = 'secret';
    const signature = `sha256=${createHmac('sha256', 'secret').update(body).digest('hex')}`;
    const result = await handleMetaWebhook({
      method: 'POST',
      query: {},
      rawBody: body,
      headers: { 'x-hub-signature-256': signature },
    });
    expect(result.status).toBe(200);
    expect((result.body as { channel?: string }).channel).toBe('whatsapp');
  });
});
