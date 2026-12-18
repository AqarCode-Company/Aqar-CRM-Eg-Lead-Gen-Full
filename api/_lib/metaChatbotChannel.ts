import { randomUUID } from 'node:crypto';
import type { AuthUser, DbApiResult } from './db.js';
import { chatbotTransaction, dispatchChatbotReply } from './chatbotRuntime.js';
import { metaPlatform, metaScope } from './chatbotTransport.js';
import { storeRoutedInbound } from './channelInbound.js';

export type MetaDmChannel = 'messenger' | 'instagram';
export interface MetaDmEvent {
  sender?: { id?: string }; recipient?: { id?: string }; timestamp?: number;
  message?: { mid?: string; text?: string; is_echo?: boolean; is_self?: boolean; attachments?: unknown[] };
}

export async function linkMetaChatbot(user: AuthUser, channel: MetaDmChannel, socialAccountId: string): Promise<DbApiResult> {
  const fail = (status: number, code: string): DbApiResult => ({ status, body: { code, error: code } });
  if (!process.env.META_APP_SECRET || !process.env.META_VERIFY_TOKEN) return fail(503, 'chatbot_meta_setup');
  return chatbotTransaction(async (client) => {
    const social = (await client.query<{ external_id: string; display_name: string | null; ready: boolean }>(
      `select external_id, display_name, (status = 'connected' and token_ciphertext is not null and
        $4 = any(scopes) and (token_expires_at is null or token_expires_at > now()) and
        (platform = 'facebook_page' or page_id is not null)) ready
        from crm.social_accounts where workspace_id = $1 and id = $2 and platform = $3 for share`,
      [user.uid, socialAccountId, metaPlatform(channel), metaScope(channel)],
    )).rows[0];
    if (!social) return fail(404, 'chatbot_missing');
    if (!social.ready || !/^\d+$/.test(social.external_id ?? '')) return fail(409, 'chatbot_meta_scope');
    const bound = (await client.query<{ id: string; status: string }>(`insert into crm.channel_accounts as a
        (id, workspace_id, channel, external_key, display_name, status, social_account_id, settings)
      values ($1, $2, $3, $4, $5, 'pending', $6, jsonb_build_object('onboarding_state', 'awaiting_webhook', 'verified_at', clock_timestamp()))
      on conflict (channel, external_key) do update set display_name = excluded.display_name, updated_at = now()
        where a.workspace_id = excluded.workspace_id and a.social_account_id = excluded.social_account_id
      returning id, status`, [randomUUID(), user.uid, channel, social.external_id, social.display_name, socialAccountId])).rows[0];
    return bound ? { status: 200, body: bound } : fail(409, 'chatbot_conflict');
  });
}

/** True means the new channel owns this event; the legacy DM insert must not also write it. */
export async function storeLinkedMetaDm(channel: MetaDmChannel, identity: string, event: MetaDmEvent,
    fetcher: typeof fetch = fetch, clock = () => new Date()): Promise<{ owned: boolean; stored: number }> {
  if (!/^\d+$/.test(identity)) return { owned: false, stored: 0 };
  const now = clock();
  const inbound = await chatbotTransaction(async (client) => {
    const account = (await client.query<{ id: string; workspace_id: string; credentials_ciphertext: null; ready: boolean }>(
      `select ca.id, ca.workspace_id, null::text credentials_ciphertext,
        (ca.status in ('pending', 'connected') and s.status = 'connected' and s.external_id = ca.external_key and
        s.platform = $3 and s.token_ciphertext is not null and $4 = any(s.scopes) and
        (s.token_expires_at is null or s.token_expires_at > now())) ready
       from crm.channel_accounts ca join crm.social_accounts s on (s.workspace_id, s.id) = (ca.workspace_id, ca.social_account_id)
       where ca.channel = $1 and ca.external_key = $2`, [channel, identity, metaPlatform(channel), metaScope(channel)],
    )).rows[0];
    if (!account) return null;
    const sender = event.sender?.id;
    const msg = event.message;
    const ts = new Date(event.timestamp ?? NaN);
    if (!account.ready || !sender || !/^\d+$/.test(sender) || sender === identity || event.recipient?.id !== identity || !msg ||
        msg.is_echo || msg.is_self || !Number.isFinite(ts.getTime()) || ts > now || ts.getTime() <= 0) return { skip: true } as const;
    const id = typeof msg.mid === 'string' && msg.mid.trim() && !msg.mid.startsWith('unverified:') ? msg.mid : null;
    if (id) await client.query(`update crm.channel_accounts set status = 'connected', updated_at = now(),
        settings = settings || jsonb_build_object('onboarding_state', 'connected', 'first_webhook_at', now())
      where workspace_id = $1 and id = $2 and status = 'pending' and settings->>'onboarding_state' = 'awaiting_webhook'
        and $3::timestamptz >= (settings->>'verified_at')::timestamptz`, [account.workspace_id, account.id, ts]);
    const text = typeof msg.text === 'string' ? msg.text : '';
    const result = await storeRoutedInbound(client, account, { providerId: id, externalContact: sender, displayName: null,
      kind: text ? 'dm' : 'attachment', text, timestamp: ts, raw: event }, now);
    return { skip: false, result } as const;
  });
  if (!inbound) return { owned: false, stored: 0 };
  if (inbound.skip) return { owned: true, stored: 0 };
  const result = inbound.result;
  const pending = result.duplicate ? result.pendingId : result.pending ? result.messageId : undefined;
  if (pending) await dispatchChatbotReply(pending, fetcher, clock);
  return { owned: true, stored: result.duplicate ? 0 : 1 };
}
