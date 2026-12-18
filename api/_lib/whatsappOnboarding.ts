import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AuthUser, DbApiResult } from './db.js';
import { chatbotTransaction } from './chatbotRuntime.js';
import { encryptionConfigured, sealSecret } from './secretBox.js';
import { graphBase } from './socialGraph.js';

const metaId = z.string().trim().regex(/^\d{5,30}$/);
const connectInput = z.object({ phoneNumberId: metaId, wabaId: metaId,
  accessToken: z.string().trim().min(12).max(4000).regex(/^\S+$/) });

async function readGraph<T>(path: string, token: string, params: Record<string, string>, fetcher: typeof fetch): Promise<T | null> {
  const url = new URL(`${graphBase()}/${path}`);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  try {
    // Node's fetch has no HTTP cache, so `cache` is not part of its RequestInit; the signal and
    // redirect are what actually matter here. The server typecheck is what caught the extra key.
    const response = await fetcher(url, { headers: { Authorization: `Bearer ${token}` },
      redirect: 'error', signal: AbortSignal.timeout(4000) });
    return response.ok ? await response.json() as T : null;
  } catch { return null; }
}

/** The token must be usable by this app, and the phone must appear in the selected WABA. */
export async function verifyWhatsappConnection(input: z.infer<typeof connectInput>, config: { appId: string; appSecret: string }, fetcher: typeof fetch) {
  const { phoneNumberId, wabaId, accessToken } = input;
  const scopeNames = ['whatsapp_business_management', 'whatsapp_business_messaging'];
  const token = (await readGraph<{ data?: { is_valid?: boolean; app_id?: string; scopes?: string[];
    granular_scopes?: { scope?: string; target_ids?: (string | number)[] }[] } }>(
    'debug_token', `${config.appId}|${config.appSecret}`, { input_token: accessToken }, fetcher,
  ))?.data;
  if (!token?.is_valid || token.app_id !== config.appId || !scopeNames.every((scope) => token.scopes?.includes(scope))) {
    return { ok: false, code: 'chatbot_wa_token' } as const;
  }
  if (token.granular_scopes?.some((grant) => scopeNames.includes(grant.scope ?? '') && grant.target_ids?.length &&
      !grant.target_ids.some((target) => String(target) === wabaId || String(target) === phoneNumberId))) {
    return { ok: false, code: 'chatbot_wa_token' } as const;
  }
  // Never follow a paging URL from a response. Carry only its opaque cursor to the fixed Graph URL.
  let cursor = '';
  for (let page = 0; page < 5; page += 1) {
    const list = await readGraph<{ data?: { id?: string; display_phone_number?: string; verified_name?: string }[];
      paging?: { next?: string; cursors?: { after?: string } } }>(
      `${wabaId}/phone_numbers`, accessToken, { fields: 'id,display_phone_number,verified_name', limit: '100', ...(cursor ? { after: cursor } : {}) }, fetcher,
    );
    if (!Array.isArray(list?.data)) return { ok: false, code: 'chatbot_wa_verify' } as const;
    const phone = list.data.find((row) => row.id === phoneNumberId);
    if (phone) return { ok: true, name: (phone.verified_name || phone.display_phone_number || 'WhatsApp').slice(0, 120),
      displayNumber: phone.display_phone_number?.slice(0, 40) || null } as const;
    const next = list.paging?.next ? list.paging.cursors?.after : undefined;
    if (!next || next === cursor) break;
    cursor = next;
  }
  return { ok: false, code: 'chatbot_wa_phone' } as const;
}

export async function connectWhatsapp(user: AuthUser, payload: unknown, fetcher: typeof fetch): Promise<DbApiResult> {
  const parsed = connectInput.safeParse(payload);
  const error = (status: number, code: string): DbApiResult => ({ status, body: { code, error: code } });
  if (!parsed.success) return error(400, 'chatbot_invalid');
  const appId = process.env.META_APP_ID ?? '';
  const appSecret = process.env.META_APP_SECRET ?? '';
  if (!metaId.safeParse(appId).success || !appSecret || !process.env.META_VERIFY_TOKEN || !encryptionConfigured()) {
    return error(503, 'chatbot_wa_setup');
  }
  const v = parsed.data;
  const result = await verifyWhatsappConnection(v, { appId, appSecret }, fetcher);
  if (!result.ok) return error(422, result.code);
  const sealed = sealSecret(v.accessToken);
  return chatbotTransaction(async (client) => {
    // A verified phone never moves between workspaces from this screen. Credential rotation
    // turns automation off and requires another inbound webhook before the account can go live.
    const written = await client.query<{ id: string }>(`insert into crm.channel_accounts as a
        (id, workspace_id, channel, external_key, display_name, status, credentials_ciphertext, settings)
      values ($1, $2, 'whatsapp', $3, $4, 'pending', $5,
        jsonb_build_object('waba_id', $6::text, 'display_number', $7::text, 'onboarding_state', 'awaiting_webhook', 'verified_at', clock_timestamp()))
      on conflict (channel, external_key) do update set display_name = excluded.display_name, status = 'pending',
        credentials_ciphertext = excluded.credentials_ciphertext,
        settings = (a.settings - 'first_webhook_at') || excluded.settings, updated_at = now()
      where a.workspace_id = excluded.workspace_id and (a.settings->>'waba_id' is null or a.settings->>'waba_id' = $6)
      returning id`, [randomUUID(), user.uid, v.phoneNumberId, result.name, sealed, v.wabaId, result.displayNumber]);
    const id = written.rows[0]?.id;
    if (!id) return error(409, 'chatbot_wa_conflict');
    await client.query(`update crm.chatbots set enabled = false, updated_at = now() where workspace_id = $1 and channel_account_id = $2`, [user.uid, id]);
    return { status: 200, body: { id, status: 'pending', onboardingState: 'awaiting_webhook' } };
  });
}
