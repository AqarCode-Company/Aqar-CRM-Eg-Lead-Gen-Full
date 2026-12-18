import type { PoolClient } from 'pg';
import { graphBase } from './socialGraph.js';
import { openSecret } from './secretBox.js';

export type LiveChannel = 'whatsapp' | 'messenger' | 'instagram' | 'telegram';
export interface ChannelCredential { channel: LiveChannel; external_key: string; status: string;
  credentials_ciphertext: string | null; social_account_id: string | null }
export const metaScope = (channel: 'messenger' | 'instagram') => channel === 'messenger' ? 'pages_messaging' : 'instagram_manage_messages';
export const metaPlatform = (channel: 'messenger' | 'instagram') => channel === 'messenger' ? 'facebook_page' : 'instagram_business';

export async function channelSendTarget(client: Pick<PoolClient, 'query'>, workspaceId: string, account: ChannelCredential, lock = false) {
  if (account.status !== 'connected') return null;
  if (account.channel === 'whatsapp' || account.channel === 'telegram') {
    return account.credentials_ciphertext ? { channel: account.channel, providerId: account.external_key, ciphertext: account.credentials_ciphertext } : null;
  }
  const row = (await client.query<{ page_id: string | null; token_ciphertext: string }>(
    `select page_id, token_ciphertext from crm.social_accounts
      where workspace_id = $1 and id = $2 and platform = $3 and external_id = $4
        and status = 'connected' and token_ciphertext is not null and $5 = any(scopes)
        and (token_expires_at is null or token_expires_at > now())${lock ? ' for share' : ''}`,
    [workspaceId, account.social_account_id, metaPlatform(account.channel), account.external_key, metaScope(account.channel)],
  )).rows[0];
  const providerId = account.channel === 'messenger' ? account.external_key : row?.page_id;
  return row && providerId ? { channel: account.channel, providerId, ciphertext: row.token_ciphertext } : null;
}

export type SendResult = { kind: 'sent'; providerId: string } | { kind: 'failed' | 'uncertain' };
export async function sendChannelText(input: { channel: LiveChannel; providerId: string;
  contact: string; ciphertext: string; body: string }, fetcher: typeof fetch = fetch): Promise<SendResult> {
  if (!/^\d+$/.test(input.providerId) || !/^\d+$/.test(input.contact)) return { kind: 'failed' };
  let token: string;
  try { token = openSecret(input.ciphertext); } catch { return { kind: 'failed' }; }
  if (!token) return { kind: 'failed' };
  const whatsapp = input.channel === 'whatsapp';
  const telegram = input.channel === 'telegram';
  if (telegram && !/^\d+:[A-Za-z0-9_-]+$/.test(token)) return { kind: 'failed' };
  const url = telegram ? `https://api.telegram.org/bot${token}/sendMessage` : `${graphBase()}/${input.providerId}/messages`;
  const payload = whatsapp ? { messaging_product: 'whatsapp', recipient_type: 'individual', to: input.contact, type: 'text', text: { body: input.body, preview_url: false } }
    : telegram ? { chat_id: input.contact, text: input.body, link_preview_options: { is_disabled: true } }
    : { recipient: { id: input.contact }, message: { text: input.body }, ...(input.channel === 'messenger' ? { messaging_type: 'RESPONSE' } : {}) };
  try {
    const response = await fetcher(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { ...(telegram ? {} : { Authorization: `Bearer ${token}` }), 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!response.ok) return { kind: response.status >= 500 ? 'uncertain' : 'failed' };
    const result = await response.json() as { messages?: { id?: unknown }[]; message_id?: unknown;
      ok?: boolean; result?: { message_id?: unknown } };
    const id = whatsapp ? result.messages?.[0]?.id
      : telegram ? (result.ok === true && Number.isSafeInteger(result.result?.message_id) ? `${input.contact}:${result.result?.message_id}` : null)
      : result.message_id;
    return typeof id === 'string' && id ? { kind: 'sent', providerId: id } : { kind: 'uncertain' };
  } catch { return { kind: 'uncertain' }; }
}
