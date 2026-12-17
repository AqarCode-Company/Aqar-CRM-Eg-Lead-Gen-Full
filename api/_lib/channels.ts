/**
 * The channel layer: one internal shape for a message whatever carried it, so the inbox, the bot and
 * the CRM read one thing instead of growing an `if` per channel.
 *
 * Two rules in here fail silently when they are wrong, so they are pure functions with tests:
 *   - the 24-hour customer service window: free-form inside it, an approved template outside it;
 *   - the six handoff rules, each with a code so the log and the report can say why.
 *
 * Nothing here sends anything.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool } from './db.js';
import { openSecret } from './secretBox.js';
import { storeWhatsappMedia } from './mediaStore.js';
import { graphBase } from './socialGraph.js';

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

export interface WhatsAppMessage {
  waMessageId: string;
  phoneNumberId: string;
  from: string;
  timestamp: Date;
  type: string;
  text: string;
  mediaId: string | null;
  mediaMime: string | null;
  profileName: string | null;
  raw: Record<string, unknown>;
}

export interface WhatsAppStatus {
  waMessageId: string;
  phoneNumberId: string;
  recipient: string;
  status: string;
  timestamp: Date;
}

export interface WhatsAppPayload {
  messages: WhatsAppMessage[];
  statuses: WhatsAppStatus[];
}

interface MetaValue {
  metadata?: { phone_number_id?: string; display_phone_number?: string };
  contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>;
  messages?: Array<Record<string, unknown>>;
  statuses?: Array<Record<string, unknown>>;
}

/** Meta's WhatsApp webhook, read into the two event kinds this service acts on. */
export function readWhatsappPayload(payload: unknown): WhatsAppPayload {
  const body = (payload ?? {}) as { entry?: Array<{ changes?: Array<{ value?: MetaValue }> }> };
  const out: WhatsAppPayload = { messages: [], statuses: [] };
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      const phoneNumberId = value.metadata?.phone_number_id ?? '';
      const name = value.contacts?.[0]?.profile?.name ?? null;
      for (const message of value.messages ?? []) {
        const id = typeof message.id === 'string' ? message.id : '';
        const from = typeof message.from === 'string' ? message.from : '';
        if (!id || !from || !phoneNumberId) continue;
        const type = typeof message.type === 'string' ? message.type : 'unknown';
        const media = (message[type] ?? {}) as { id?: string; mime_type?: string };
        const textBody =
          type === 'text' && message.text && typeof message.text === 'object'
            ? String((message.text as { body?: string }).body ?? '')
            : type === 'button' && message.button && typeof message.button === 'object'
              ? String((message.button as { text?: string }).text ?? '')
              : type === 'interactive' && message.interactive && typeof message.interactive === 'object'
                ? String(
                    ((message.interactive as { button_reply?: { title?: string }; list_reply?: { title?: string } })
                      .button_reply?.title ??
                      (message.interactive as { list_reply?: { title?: string } }).list_reply?.title ??
                      ''),
                  )
                : '';
        out.messages.push({
          waMessageId: id,
          phoneNumberId,
          from,
          timestamp: new Date(Number(message.timestamp ?? 0) * 1000),
          type,
          text: textBody,
          mediaId: typeof media.id === 'string' ? media.id : null,
          mediaMime: typeof media.mime_type === 'string' ? media.mime_type : null,
          profileName: name,
          raw: message,
        });
      }
      for (const status of value.statuses ?? []) {
        const id = typeof status.id === 'string' ? status.id : '';
        if (!id) continue;
        out.statuses.push({
          waMessageId: id,
          phoneNumberId,
          recipient: typeof status.recipient_id === 'string' ? status.recipient_id : '',
          status: typeof status.status === 'string' ? status.status : 'unknown',
          timestamp: new Date(Number(status.timestamp ?? 0) * 1000),
        });
      }
    }
  }
  return out;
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
const PRICE_WORDS = ['سعر', 'أسعار', 'كام', 'بكام', 'خصم', 'تخفيض', 'عرض سعر', 'تعاقد', 'price', 'discount', 'quote'];
const COMPLAINT_WORDS = ['شكوى', 'زعلان', 'مش راضي', 'سيء', 'وحش', 'مضايق', 'complaint', 'refund', 'استرجاع'];
const SCOPE_WORDS = ['محامي', 'قانوني', 'قضية', 'جهة رسمية', 'نيابة', 'شكوى رسمية', 'legal', 'lawsuit', 'police'];

/** Every price, discount and delivery promise the bot may never write. */
const FORBIDDEN = [
  /\d+\s*(جنيه|ج\.م|egp|ريال|sar|دولار|usd|\$)/i,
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
  if (HUMAN_WORDS.some((word) => text.includes(word))) return 'asked_for_human';
  if (COMPLAINT_WORDS.some((word) => text.includes(word))) return 'complaint';
  if (SCOPE_WORDS.some((word) => text.includes(word))) return 'out_of_scope';
  if (PRICE_WORDS.some((word) => text.includes(word))) return 'price_or_discount';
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

/**
 * Store one inbound WhatsApp message: find the client number it arrived on, move the conversation's
 * window, write the unified row, and mark a handoff when a rule fires.
 *
 * A message for a phone_number_id this workspace never connected is counted and dropped: Meta must
 * not retry forever for a number nobody claimed.
 */
export async function storeWhatsappEvents(payload: unknown): Promise<{
  stored: number;
  statuses: number;
  unknown: number;
  handoffs: number;
}> {
  const parsed = readWhatsappPayload(payload);
  // Nothing to store means no database connection at all: Meta pings this route, and an empty event
  // must not cost a connection.
  if (!parsed.messages.length && !parsed.statuses.length) {
    return { stored: 0, statuses: 0, unknown: 0, handoffs: 0 };
  }
  const pool = getDbPool();
  let stored = 0;
  let statuses = 0;
  let unknown = 0;
  let handoffs = 0;
  for (const message of parsed.messages) {
    const account = await pool.query<{ id: string; workspace_id: string; credentials_ciphertext: string | null }>(
      "select id, workspace_id, credentials_ciphertext from crm.channel_accounts where channel = 'whatsapp' and external_key = $1 limit 1",
      [message.phoneNumberId],
    );
    if (!account.rowCount) {
      unknown += 1;
      continue;
    }
    const accountId = account.rows[0].id;
    const workspaceId = account.rows[0].workspace_id;
    const conversation = await pool.query<{ id: string; low_confidence_streak: number }>(
      `insert into crm.channel_conversations
         (id, workspace_id, channel_account_id, external_contact, display_name, last_inbound_at, window_expires_at)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (channel_account_id, external_contact) do update
          set last_inbound_at = greatest(coalesce(crm.channel_conversations.last_inbound_at, excluded.last_inbound_at), excluded.last_inbound_at),
              window_expires_at = greatest(coalesce(crm.channel_conversations.window_expires_at, excluded.window_expires_at), excluded.window_expires_at),
              display_name = coalesce(excluded.display_name, crm.channel_conversations.display_name),
              updated_at = now()
       returning id, low_confidence_streak`,
      [
        randomUUID(),
        workspaceId,
        accountId,
        message.from,
        message.profileName,
        message.timestamp,
        windowExpiry(message.timestamp),
      ],
    );
    const conversationId = conversation.rows[0].id;
    const result = await pool.query(
      `insert into crm.channel_messages
         (id, workspace_id, channel_account_id, conversation_id, direction, external_id, external_contact,
          author_name, kind, body, media_id, media_mime, received_at, status, raw)
       values ($1, $2, $3, $4, 'in', $5, $6, $7, $8, $9, $10, $11, $12, 'new', $13::jsonb)
       on conflict (channel_account_id, external_id) do nothing`,
      [
        randomUUID(),
        workspaceId,
        accountId,
        conversationId,
        message.waMessageId,
        message.from,
        message.profileName,
        message.type,
        message.text || `[${message.type}]`,
        message.mediaId,
        message.mediaMime,
        message.timestamp,
        JSON.stringify(message.raw),
      ],
    );
    stored += result.rowCount ?? 0;
    // The message is already stored; the attachment is copied afterwards, so a bucket that is down or
    // not configured costs the file, not the conversation. Meta's URLs expire, so a failure here means
    // the media is fetched again from the media id, which stays in the raw payload.
    if (message.mediaId && account.rows[0].credentials_ciphertext) {
      let token = '';
      try {
        token = openSecret(account.rows[0].credentials_ciphertext);
      } catch {
        token = '';
      }
      if (token) {
        const stored = await storeWhatsappMedia({
          mediaId: message.mediaId,
          mime: message.mediaMime,
          token,
          channelAccountId: accountId,
          graphBase: graphBase(),
        });
        if (stored.ok) {
          await pool.query(
            "update crm.channel_messages set media_path = $3, updated_at = now() where channel_account_id = $1 and external_id = $2",
            [accountId, message.waMessageId, stored.key],
          );
        }
      }
    }
    const reason = handoffReason({
      text: message.text,
      lowConfidenceStreak: conversation.rows[0].low_confidence_streak ?? 0,
      draftHasForbiddenClaim: false,
    });
    if (reason) {
      const inserted = await pool.query(
        `insert into crm.channel_handoffs (id, workspace_id, conversation_id, reason, detail)
         select $1, $2, $3, $4, $5
          where not exists (
            select 1 from crm.channel_handoffs h
             where h.conversation_id = $3 and h.reason = $4 and h.resolved_at is null)`,
        [randomUUID(), workspaceId, conversationId, reason, message.text.slice(0, 500)],
      );
      handoffs += inserted.rowCount ?? 0;
      await pool.query(
        'update crm.channel_conversations set needs_human = true, updated_at = now() where id = $1',
        [conversationId],
      );
    }
  }
  for (const status of parsed.statuses) {
    const result = await pool.query(
      `update crm.channel_messages m set delivery_status = $2, updated_at = now()
         from crm.channel_accounts a
        where a.id = m.channel_account_id and a.external_key = $3 and m.external_id = $1`,
      [status.waMessageId, status.status, status.phoneNumberId],
    );
    statuses += result.rowCount ?? 0;
  }
  return { stored, statuses, unknown, handoffs };
}
