import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { handoffReason, windowExpiry } from './channelPolicy.js';
import { handToTeam, recordChatbotInbound, type ConversationState } from './chatbotRuntime.js';

/** Normalized inbound record, produced only after authenticating the provider and routing account. */
export interface RoutedInbound {
  providerId: string | null; externalContact: string; displayName: string | null;
  kind: string; text: string; timestamp: Date; mediaId?: string | null; mediaMime?: string | null; raw: unknown;
}
export async function storeRoutedInbound(client: PoolClient,
    account: { id: string; workspace_id: string; credentials_ciphertext: string | null }, message: RoutedInbound, now: Date, windowed = true) {
  const { id: accountId, workspace_id: workspaceId } = account;
  const conversation = (await client.query<ConversationState>(
    `insert into crm.channel_conversations as cv
       (id, workspace_id, channel_account_id, external_contact, display_name, last_inbound_at, window_expires_at)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (channel_account_id, external_contact) do update
       set last_inbound_at = greatest(cv.last_inbound_at, excluded.last_inbound_at),
           window_expires_at = greatest(cv.window_expires_at, excluded.window_expires_at),
           display_name = coalesce(excluded.display_name, cv.display_name), updated_at = now()
       where cv.workspace_id = excluded.workspace_id
     returning *`,
    [randomUUID(), workspaceId, accountId, message.externalContact, message.displayName, message.timestamp, windowed ? windowExpiry(message.timestamp) : null],
  )).rows[0];
  if (!conversation || conversation.workspace_id !== workspaceId) throw new Error('Channel conversation workspace mismatch.');
  const messageId = randomUUID();
  const providerId = message.providerId || `unverified:${messageId}`;
  const inserted = await client.query(
    `insert into crm.channel_messages
       (id, workspace_id, channel_account_id, conversation_id, direction, external_id, external_contact,
        author_name, kind, body, media_id, media_mime, received_at, status, raw)
     values ($1, $2, $3, $4, 'in', $5, $6, $7, $8, $9, $10, $11, $12, 'new', $13::jsonb)
     on conflict (channel_account_id, external_id) do nothing`,
    [messageId, workspaceId, accountId, conversation.id, providerId, message.externalContact,
      message.displayName, message.kind, message.text.slice(0, 4000) || `[${message.kind}]`,
      message.mediaId, message.mediaMime, message.timestamp, JSON.stringify(message.raw)],
  );
  if (!inserted.rowCount) {
    const pending = (await client.query<{ id: string }>(
      `select m.id from crm.channel_messages m join crm.chatbot_decisions d on d.inbound_message_id = m.id and d.workspace_id = m.workspace_id
       where m.workspace_id = $1 and m.channel_account_id = $2 and m.external_id = $3 and d.delivery = 'pending'`,
      [workspaceId, accountId, providerId],
    )).rows[0];
    return { duplicate: true, pendingId: pending?.id } as const;
  }
  if (!message.providerId) return { duplicate: false, messageId, account, pending: false,
    handoffs: await handToTeam(client, conversation, 'out_of_scope', message.text) } as const;
  const bot = await recordChatbotInbound(client, { conversation, messageId, text: message.text.slice(0, 4000), timestamp: message.timestamp, now });
  let handoffCount = bot.handoffs;
  if (!bot.active) {
    const reason = handoffReason({ text: message.text, lowConfidenceStreak: conversation.low_confidence_streak,
      draftHasForbiddenClaim: false, now });
    if (reason) handoffCount += await handToTeam(client, conversation, reason, message.text);
  }
  return { duplicate: false, messageId, account, pending: bot.pending, handoffs: handoffCount } as const;
}
