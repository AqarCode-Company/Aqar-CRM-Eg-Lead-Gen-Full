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

/** An approved template, by the name and language Meta knows it by, plus the values its body expects. */
export interface ChannelTemplate { name: string; language: string; parameters: string[] }

/**
 * Outside the 24-hour service window Meta accepts an approved template and nothing else, so this is
 * the one send that is legal on a closed window. Only WhatsApp has templates: any other channel is
 * refused rather than sent something Meta will not understand.
 *
 * The payload is Meta's template shape: the name and language pick the template, and the body
 * components fill its placeholders in order. Nothing is invented here - the name must already be
 * approved in crm.whatsapp_templates, which is what the caller checks before it gets this far.
 */
export async function sendChannelTemplate(input: { channel: LiveChannel; providerId: string;
  contact: string; ciphertext: string; template: ChannelTemplate }, fetcher: typeof fetch = fetch): Promise<SendResult> {
  if (input.channel !== 'whatsapp') return { kind: 'failed' };
  if (!/^\d+$/.test(input.providerId) || !/^\d+$/.test(input.contact)) return { kind: 'failed' };
  if (!/^[a-z0-9_]{1,512}$/.test(input.template.name) || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(input.template.language)) return { kind: 'failed' };
  let token: string;
  try { token = openSecret(input.ciphertext); } catch { return { kind: 'failed' }; }
  if (!token) return { kind: 'failed' };
  const parameters = input.template.parameters.slice(0, 10).map((value) => ({ type: 'text', text: value.slice(0, 1000) }));
  const payload = { messaging_product: 'whatsapp', recipient_type: 'individual', to: input.contact, type: 'template',
    template: { name: input.template.name, language: { code: input.template.language },
      ...(parameters.length ? { components: [{ type: 'body', parameters }] } : {}) } };
  try {
    const response = await fetcher(`${graphBase()}/${input.providerId}/messages`, { method: 'POST', redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!response.ok) return { kind: response.status >= 500 ? 'uncertain' : 'failed' };
    const result = await response.json() as { messages?: { id?: unknown }[] };
    const id = result.messages?.[0]?.id;
    return typeof id === 'string' && id ? { kind: 'sent', providerId: id } : { kind: 'uncertain' };
  } catch { return { kind: 'uncertain' }; }
}
