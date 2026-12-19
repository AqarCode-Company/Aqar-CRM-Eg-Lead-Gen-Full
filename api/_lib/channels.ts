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
import { getDbPool } from './db.js';
import { openSecret } from './secretBox.js';
import { storeWhatsappMedia } from './mediaStore.js';
import { graphBase } from './socialGraph.js';

import { chatbotTransaction, dispatchChatbotReply } from './chatbotRuntime.js';
import { storeRoutedInbound } from './channelInbound.js';
export * from './channelPolicy.js';

export interface WhatsAppMessage {
  waMessageId: string;
  phoneNumberId: string;
  wabaId: string | null;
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
  const body = (payload ?? {}) as { entry?: Array<{ id?: string; changes?: Array<{ value?: MetaValue }> }> };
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
          wabaId: typeof entry.id === 'string' ? entry.id : null,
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

/**
 * Store one inbound WhatsApp message: find the client number it arrived on, move the conversation's
 * window, write the unified row, and mark a handoff when a rule fires.
 *
 * A message for a phone_number_id this workspace never connected is counted and dropped: Meta must
 * not retry forever for a number nobody claimed.
 */
export async function storeWhatsappEvents(payload: unknown, fetcher: typeof fetch = fetch, clock = () => new Date()): Promise<{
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
    const now = clock();
    // Malformed/future timestamps must not manufacture a longer messaging window.
    if (!Number.isFinite(message.timestamp.getTime()) || message.timestamp.getTime() <= 0 || message.timestamp > now) continue;
    const inbound = await chatbotTransaction(async (client) => {
      const account = (await client.query<{ id: string; workspace_id: string; credentials_ciphertext: string | null }>(
        `select id, workspace_id, credentials_ciphertext from crm.channel_accounts
          where channel = 'whatsapp' and external_key = $1 and (settings->>'waba_id' is null or settings->>'waba_id' = $2)`,
        [message.phoneNumberId, message.wabaId],
      )).rows[0];
      if (!account) return null;
      if (message.wabaId) await client.query(`update crm.channel_accounts set status = 'connected', updated_at = now(),
          settings = settings || jsonb_build_object('onboarding_state', 'connected', 'first_webhook_at', now())
        where workspace_id = $1 and id = $2 and status = 'pending' and settings->>'onboarding_state' = 'awaiting_webhook'
          and settings->>'waba_id' = $3 and $4::timestamptz >= date_trunc('second', (settings->>'verified_at')::timestamptz)`,
      [account.workspace_id, account.id, message.wabaId, message.timestamp]);
      return storeRoutedInbound(client, account, { providerId: message.waMessageId, externalContact: message.from,
        displayName: message.profileName, kind: message.type, text: message.text,
        timestamp: message.timestamp, mediaId: message.mediaId, mediaMime: message.mediaMime, raw: message.raw }, now);
    });
    if (!inbound) { unknown += 1; continue; }
    if (inbound.duplicate) {
      if (inbound.pendingId) handoffs += await dispatchChatbotReply(inbound.pendingId, fetcher, clock);
      continue;
    }
    stored += 1;
    handoffs += inbound.handoffs;
    if (inbound.pending) handoffs += await dispatchChatbotReply(inbound.messageId, fetcher, clock);
    // Attachments are best-effort; storage cannot prevent the text or handoff from being committed.
    if (message.mediaId && inbound.account.credentials_ciphertext) {
      let token = '';
      try { token = openSecret(inbound.account.credentials_ciphertext); } catch { /* No usable credential. */ }
      if (token) {
        const media = await storeWhatsappMedia({ mediaId: message.mediaId, mime: message.mediaMime, token,
          channelAccountId: inbound.account.id, graphBase: graphBase() });
        if (media.ok) await pool.query('update crm.channel_messages set media_path = $2, updated_at = now() where id = $1 and workspace_id = $3 and channel_account_id = $4',
          [inbound.messageId, media.key, inbound.account.workspace_id, inbound.account.id]);
      }
    }
  }
  for (const status of parsed.statuses) {
    const result = await pool.query(
      `update crm.channel_messages m set delivery_status = $2, updated_at = now()
         from crm.channel_accounts a
        where a.id = m.channel_account_id and a.workspace_id = m.workspace_id and a.channel = 'whatsapp' and a.external_key = $3 and m.external_id = $1`,
      [status.waMessageId, status.status, status.phoneNumberId],
    );
    statuses += result.rowCount ?? 0;
  }
  return { stored, statuses, unknown, handoffs };
}
