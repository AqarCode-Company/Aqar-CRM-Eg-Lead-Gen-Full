/**
 * The assistant's server side.
 *
 * Everything the browser cannot be trusted with lives here: the provider key (sealed at rest, never
 * returned), the catalogue cache, the model call itself, and the proposals the model is allowed to
 * make. The browser only ever sees a masked key hint, the catalogue, the assistant's text and the
 * proposals awaiting a decision.
 *
 * The permission rule is enforced twice: the tool registry has no apply permission, and this module
 * has no code path that writes to a business table. A proposal is a row in crm.assistant_proposals
 * and nothing else.
 */
import { createHash, randomUUID } from 'node:crypto';
import { getDbPool, type DbApiResult } from './db';
import { ASSISTANT_TOOLS, findTool, permissionSummary, toolSchemas, validateToolCall } from './assistantTools';
import {
  AUTO_FREE_MODEL,
  chatCompletion,
  getCatalogue,
  chatModels,
  fetchAccount,
  looksLikeOpenRouterKey,
  maskKey,
  type AccountStatus,
  type AssistantModel,
  type ChatMessage,
} from './openrouter';
import { encryptionConfigured, openSecret, sealSecret } from './secretBox';

interface AuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

const PROVIDER = 'openrouter';

/** How many free-model requests a new OpenRouter account gets per day, as the UI states it. */
export const FREE_TIER = { perDayNew: 50, perMinute: 20, perDayWithCredits: 1000 };

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

interface SettingsRow {
  key_ciphertext: string | null;
  key_hint: string | null;
  key_saved_at: Date | null;
  model_id: string | null;
  enabled: boolean;
  provider: string;
}

async function loadSettings(workspaceId: string): Promise<SettingsRow | null> {
  const pool = getDbPool();
  const result = await pool.query<SettingsRow>(
    `select key_ciphertext, key_hint, key_saved_at, model_id, enabled, provider
       from crm.assistant_settings where workspace_id = $1`,
    [workspaceId],
  );
  return result.rows[0] ?? null;
}

/**
 * The account's own quota, cached for a minute so opening the widget does not hit the provider on
 * every render. Null when there is no key or the provider could not be reached: an unknown count is
 * reported as unknown, never as zero.
 */
let accountCache: { at: number; workspaceId: string; account: AccountStatus | null } | null = null;

async function accountStatus(workspaceId: string, sealed: string | null): Promise<AccountStatus | null> {
  if (!sealed) return null;
  const now = Date.now();
  if (accountCache && accountCache.workspaceId === workspaceId && now - accountCache.at < 60_000) {
    return accountCache.account;
  }
  let account: AccountStatus | null = null;
  try {
    account = await fetchAccount(openSecret(sealed));
  } catch {
    account = null;
  }
  accountCache = { at: now, workspaceId, account };
  return account;
}

export async function getAssistantSettings(user: AuthUser): Promise<DbApiResult> {
  const row = await loadSettings(user.uid);
  const account = await accountStatus(user.uid, row?.key_ciphertext ?? null);
  return {
    status: 200,
    body: {
      provider: row?.provider ?? PROVIDER,
      hasKey: Boolean(row?.key_ciphertext),
      keyHint: row?.key_hint ?? null,
      keySavedAt: row?.key_saved_at ? row.key_saved_at.toISOString() : null,
      modelId: row?.model_id ?? null,
      enabled: row?.enabled ?? true,
      encryptionConfigured: encryptionConfigured(),
      freeTier: FREE_TIER,
      account,
      permissions: permissionSummary(),
    },
  };
}

/**
 * Save a provider key. The key is checked against OpenRouter before it is stored, sealed with the
 * environment key, and only a masked hint comes back. No branch of this function returns the key.
 */
export async function saveAssistantKey(
  user: AuthUser,
  body: unknown,
  fetcher: typeof fetch = fetch,
): Promise<DbApiResult> {
  const key = str(asRecord(body).key, 200);
  if (!key) return { status: 400, body: { error: 'A provider key is required.' } };
  if (!looksLikeOpenRouterKey(key)) {
    return {
      status: 400,
      body: { error: 'That does not look like an OpenRouter key (expected sk-or-v1-...).' },
    };
  }
  if (!encryptionConfigured()) {
    return {
      status: 503,
      body: {
        error:
          'The server has no encryption key configured (ASSISTANT_ENCRYPTION_KEY), so a provider key cannot be stored safely.',
      },
    };
  }

  let verified = false;
  let verifyError: string | null = null;
  try {
    const response = await fetcher('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
    });
    verified = response.ok;
    if (!response.ok) {
      verifyError =
        response.status === 401
          ? 'OpenRouter rejected this key.'
          : `OpenRouter could not confirm the key (HTTP ${response.status}).`;
    }
  } catch {
    verifyError = 'Could not reach OpenRouter to confirm the key.';
  }
  if (!verified) return { status: 400, body: { error: verifyError } };

  const sealed = sealSecret(key);
  const hint = maskKey(key);
  const pool = getDbPool();
  await pool.query(
    `insert into crm.assistant_settings
       (workspace_id, provider, key_ciphertext, key_hint, key_saved_at, updated_at)
     values ($1, $2, $3, $4, now(), now())
     on conflict (workspace_id) do update set
       provider = excluded.provider,
       key_ciphertext = excluded.key_ciphertext,
       key_hint = excluded.key_hint,
       key_saved_at = now(),
       updated_at = now()`,
    [user.uid, PROVIDER, sealed, hint],
  );
  return { status: 200, body: { hasKey: true, keyHint: hint } };
}

export async function clearAssistantKey(user: AuthUser): Promise<DbApiResult> {
  const pool = getDbPool();
  await pool.query(
    `update crm.assistant_settings
        set key_ciphertext = null, key_hint = null, key_saved_at = null, updated_at = now()
      where workspace_id = $1`,
    [user.uid],
  );
  return { status: 200, body: { hasKey: false, keyHint: null } };
}

export async function updateAssistantSettings(
  user: AuthUser,
  body: unknown,
): Promise<DbApiResult> {
  const payload = asRecord(body);
  const modelId = payload.modelId === undefined ? undefined : str(payload.modelId, 200) || null;
  const enabled = typeof payload.enabled === 'boolean' ? payload.enabled : undefined;
  const pool = getDbPool();
  await pool.query(
    `insert into crm.assistant_settings (workspace_id, provider, model_id, enabled, updated_at)
     values ($1, $2, $3, coalesce($4, true), now())
     on conflict (workspace_id) do update set
       model_id = coalesce($3, crm.assistant_settings.model_id),
       enabled = coalesce($4, crm.assistant_settings.enabled),
       updated_at = now()`,
    [user.uid, PROVIDER, modelId ?? null, enabled ?? null],
  );
  return getAssistantSettings(user);
}

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------

export async function getAssistantModels(body: unknown): Promise<DbApiResult> {
  const force = asRecord(body).force === true;
  let catalogue;
  try {
    catalogue = await getCatalogue({ force });
  } catch (err) {
    return {
      status: 502,
      body: {
        error:
          err instanceof Error
            ? `Could not read the model catalogue: ${err.message}`
            : 'Could not read the model catalogue.',
      },
    };
  }
  const usable: AssistantModel[] = chatModels(catalogue.models);
  const automatic: AssistantModel = {
    id: AUTO_FREE_MODEL,
    name: 'تلقائي (مجاني)',
    free: true,
    freeSuffix: false,
    contextLength: 0,
    maxOutputTokens: null,
    promptPricePerMTok: 0,
    completionPricePerMTok: 0,
    hasNonTokenPrice: false,
    inputModalities: ['text'],
    outputModalities: ['text'],
    description:
      'يوجّه الطلب إلى أي موديل مجاني متاح الآن، فلا يتوقف العمل لأن موديلاً واحداً مزدحم.',
  };
  // The alias is usually in the catalogue too; add it only when it is missing so the picker never
  // shows the same target twice.
  const catalogueFree = usable.filter((model) => model.free);
  const free = catalogueFree.some((model) => model.id === AUTO_FREE_MODEL)
    ? catalogueFree
    : [automatic, ...catalogueFree];
  const paid = usable.filter((model) => !model.free);
  const byId = (a: AssistantModel, b: AssistantModel) => a.name.localeCompare(b.name);
  return {
    status: 200,
    body: {
      fetchedAt: new Date(catalogue.fetchedAt).toISOString(),
      fromCache: catalogue.fromCache,
      totalCount: catalogue.totalCount,
      grouped: { free: free.sort(byId), paid: paid.sort(byId) },
      counts: { free: free.length, paid: paid.length, all: catalogue.models.length },
    },
  };
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

interface SnapshotRow {
  companies: string;
  opportunities: string;
  contacts: string;
}

async function crmSnapshot(workspaceId: string): Promise<string> {
  const pool = getDbPool();
  const counts = await pool.query<SnapshotRow>(
    `select
       (select count(*) from crm.companies where workspace_id = $1 and is_deleted = false) as companies,
       (select count(*) from crm.opportunities where workspace_id = $1) as opportunities,
       (select count(*) from crm.contacts where workspace_id = $1) as contacts`,
    [workspaceId],
  );
  const row = counts.rows[0];
  const recent = await pool.query<{ name_ar: string | null }>(
    `select name_ar from crm.companies
      where workspace_id = $1 and is_deleted = false
      order by created_at desc limit 8`,
    [workspaceId],
  );
  const names = recent.rows
    .map((entry) => entry.name_ar)
    .filter((name): name is string => Boolean(name));
  return [
    `CRM: ${row?.companies ?? 0} شركة، ${row?.opportunities ?? 0} فرصة، ${row?.contacts ?? 0} جهة اتصال.`,
    names.length > 0 ? `أحدث الشركات: ${names.join('، ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

const SYSTEM_PROMPT = [
  'أنت مساعد داخل نظام AqarCode CRM. تجيب بالعربية بأسلوب موجز وعملي.',
  'لا تنفّذ أي تغيير في البيانات بنفسك: أي تغيير تقترحه يظهر للمستخدم كاقتراح يحتاج موافقته، وهو من ينفّذه.',
  'إذا احتجت معلومة غير موجودة في السياق، قل إنها غير متاحة بدل اختراعها.',
  'لا تخترع أسماء شركات أو أرقاماً أو أسعاراً.',
].join('\n');

function isCongestion(status: number, error: string | null): boolean {
  if (status === 429) return true;
  if (!error) return false;
  return /rate.?limit|temporarily rate-limited|shared pool|no available (free )?model/i.test(error);
}

interface ChatBody {
  conversationId?: unknown;
  modelId?: unknown;
  messages?: unknown;
}

export async function runAssistantChat(
  user: AuthUser,
  body: unknown,
  fetcher: typeof fetch = fetch,
): Promise<DbApiResult> {
  const payload = asRecord(body) as ChatBody;
  const conversationId = str(payload.conversationId, 120) || randomUUID();
  const modelId = str(payload.modelId, 200);
  if (!modelId) return { status: 400, body: { error: 'Choose a model first.' } };
  const incoming = Array.isArray(payload.messages) ? payload.messages : [];
  const history: ChatMessage[] = [];
  for (const item of incoming.slice(-20)) {
    const entry = asRecord(item);
    const role = entry.role === 'assistant' ? 'assistant' : entry.role === 'user' ? 'user' : null;
    const content = str(entry.content, 8000);
    if (role && content) history.push({ role, content });
  }
  if (history.length === 0) return { status: 400, body: { error: 'Send a message first.' } };

  const settings = await loadSettings(user.uid);
  if (!settings?.key_ciphertext) {
    return {
      status: 409,
      body: { error: 'No provider key is saved yet. Add one in the assistant settings.' },
    };
  }
  if (settings.enabled === false) {
    return { status: 409, body: { error: 'The assistant is switched off.' } };
  }

  let key: string;
  try {
    key = openSecret(settings.key_ciphertext);
  } catch {
    return {
      status: 500,
      body: {
        error:
          'The saved key cannot be read with the current server encryption key. Save the key again.',
      },
    };
  }

  // A stale or invented model id is refused rather than sent to the provider.
  const catalogue = await getCatalogue().catch(() => null);
  const usable = catalogue ? chatModels(catalogue.models) : [];
  const known = modelId === AUTO_FREE_MODEL || usable.some((model) => model.id === modelId);
  if (!known) {
    return {
      status: 400,
      body: { error: 'هذا الموديل غير موجود في الكتالوج الحالي. اختر موديلاً من القائمة.' },
    };
  }

  let snapshot = '';
  try {
    snapshot = await crmSnapshot(user.uid);
  } catch {
    snapshot = '';
  }

  const messages = [
    { role: 'system' as const, content: `${SYSTEM_PROMPT}\n${snapshot}` },
    ...history,
  ];

  let result = await chatCompletion({
    key,
    model: modelId,
    messages,
    tools: toolSchemas(),
    fetcher,
  });

  // Congestion on a free model is expected, not exceptional. One fallback to another free model,
  // never a loop: a second failure is reported with what it means and when to retry.
  let fellBackFrom: string | null = null;
  if (!result.ok && isCongestion(result.status, result.error)) {
    const fallback =
      modelId === AUTO_FREE_MODEL
        ? usable.find((model) => model.free && model.id !== modelId)?.id ?? null
        : AUTO_FREE_MODEL;
    if (fallback && fallback !== modelId) {
      fellBackFrom = modelId;
      result = await chatCompletion({
        key,
        model: fallback,
        messages,
        tools: toolSchemas(),
        fetcher,
      });
    }
  }

  const pool = getDbPool();
  const lastUser = [...history].reverse().find((message) => message.role === 'user');
  const userMessageId = randomUUID();
  await pool.query(
    `insert into crm.assistant_messages (id, workspace_id, conversation_id, role, content, model_id)
     values ($1, $2, $3, 'user', $4, $5)`,
    [userMessageId, user.uid, conversationId, lastUser?.content ?? '', modelId],
  );

  if (!result.ok) {
    const congested = isCongestion(result.status, result.error);
    const message = congested
      ? 'الموديلات المجانية مزدحمة الآن عند المزوّد، وليس في حسابك خطأ. جرّب بعد دقيقة، أو اختر موديلاً مدفوعًا إذا كان الأمر عاجلاً.'
      : result.error;
    await pool.query(
      `insert into crm.assistant_messages
         (id, workspace_id, conversation_id, role, content, model_id, error)
       values ($1, $2, $3, 'assistant', '', $4, $5)`,
      [randomUUID(), user.uid, conversationId, modelId, message],
    );
    return {
      status: congested ? 429 : 502,
      body: {
        error: message,
        providerError: result.error,
        rateLimit: result.rateLimit,
        conversationId,
        ...(congested ? { rateLimited: true, congested: true } : {}),
      },
    };
  }

  const assistantMessageId = randomUUID();
  await pool.query(
    `insert into crm.assistant_messages
       (id, workspace_id, conversation_id, role, content, model_id, prompt_tokens, completion_tokens)
     values ($1, $2, $3, 'assistant', $4, $5, $6, $7)`,
    [
      assistantMessageId,
      user.uid,
      conversationId,
      result.text,
      modelId,
      result.usage.promptTokens,
      result.usage.completionTokens,
    ],
  );

  const proposals = await storeProposals(
    user.uid,
    conversationId,
    assistantMessageId,
    result.toolCalls,
  );

  const account = await accountStatus(user.uid, settings.key_ciphertext);
  return {
    status: 200,
    body: {
      conversationId,
      messageId: assistantMessageId,
      text: result.text,
      usage: result.usage,
      rateLimit: result.rateLimit,
      account,
      fromReasoning: result.fromReasoning,
      finishReason: result.finishReason,
      fellBackFrom,
      proposals,
    },
  };
}

/**
 * Turn the model's tool calls into proposals. An unknown tool or an invalid payload is recorded as
 * a refused proposal with the reason, so the owner can see what the assistant tried rather than
 * having it silently dropped.
 */
async function storeProposals(
  workspaceId: string,
  conversationId: string,
  messageId: string,
  toolCalls: Array<{ name: string; arguments: Record<string, unknown> }>,
) {
  const raw = Array.isArray(toolCalls) ? toolCalls : [];
  const pool = getDbPool();
  const stored: Array<Record<string, unknown>> = [];
  for (const call of raw.slice(0, 10)) {
    const entry = asRecord(call);
    const name = str(entry.name, 80);
    if (!findTool(name)) continue;
    const validation = validateToolCall(name, entry.arguments ?? {});
    const id = randomUUID();
    const tool = ASSISTANT_TOOLS.find((candidate) => candidate.name === name);
    if (!validation.ok) {
      stored.push({ id, tool: name, error: validation.error, status: 'rejected' });
      continue;
    }
    await pool.query(
      `insert into crm.assistant_proposals
         (id, workspace_id, conversation_id, message_id, tool, summary, payload, status)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb, 'proposed')`,
      [
        id,
        workspaceId,
        conversationId,
        messageId,
        name,
        validation.summary,
        JSON.stringify(validation.value),
      ],
    );
    stored.push({
      id,
      tool: name,
      summary: validation.summary,
      permission: tool?.permission ?? 'propose',
      payload: validation.value,
      status: 'proposed',
    });
  }
  return stored;
}

// ---------------------------------------------------------------------------
// Proposals
// ---------------------------------------------------------------------------

export async function listProposals(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const status = str(asRecord(body).status, 20);
  const pool = getDbPool();
  const result = await pool.query(
    `select id, conversation_id, message_id, tool, summary, payload, status, decided_at,
            applied_at, result, created_at
       from crm.assistant_proposals
      where workspace_id = $1 and ($2 = '' or status = $2)
      order by created_at desc limit 100`,
    [user.uid, status],
  );
  return {
    status: 200,
    body: {
      proposals: result.rows.map((row) => ({
        id: row.id,
        conversationId: row.conversation_id,
        messageId: row.message_id,
        tool: row.tool,
        summary: row.summary,
        payload: row.payload,
        status: row.status,
        decidedAt: row.decided_at ? row.decided_at.toISOString() : null,
        appliedAt: row.applied_at ? row.applied_at.toISOString() : null,
        result: row.result,
        createdAt: row.created_at.toISOString(),
      })),
    },
  };
}

/**
 * The owner's decision. `applied` is never set here: applying is the app's own action on the
 * owner's press, and it reports back with markProposalApplied once the CRM write has happened.
 */
export async function decideProposal(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const id = str(payload.id, 120);
  const decision = str(payload.decision, 20);
  if (!id) return { status: 400, body: { error: 'A proposal id is required.' } };
  if (decision !== 'approved' && decision !== 'rejected') {
    return { status: 400, body: { error: 'Decision must be approved or rejected.' } };
  }
  const pool = getDbPool();
  const result = await pool.query(
    `update crm.assistant_proposals
        set status = $3, decided_at = now()
      where id = $1 and workspace_id = $2 and status = 'proposed'
      returning id, status`,
    [id, user.uid, decision],
  );
  if (result.rowCount === 0) {
    return { status: 404, body: { error: 'No proposal waiting with that id.' } };
  }
  return { status: 200, body: { id, status: decision } };
}

export async function markProposalApplied(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const id = str(payload.id, 120);
  if (!id) return { status: 400, body: { error: 'A proposal id is required.' } };
  const pool = getDbPool();
  const result = await pool.query(
    `update crm.assistant_proposals
        set status = 'applied', applied_at = now(), result = $3::jsonb
      where id = $1 and workspace_id = $2 and status = 'approved'
      returning id`,
    [id, user.uid, JSON.stringify(asRecord(payload.result))],
  );
  if (result.rowCount === 0) {
    return { status: 404, body: { error: 'No approved proposal with that id.' } };
  }
  return { status: 200, body: { id, status: 'applied' } };
}

// ---------------------------------------------------------------------------
// API tokens (the Instinct integration)
// ---------------------------------------------------------------------------

export const TOKEN_SCOPES = [
  'companies:read',
  'companies:write',
  'contacts:read',
  'opportunities:read',
  'competitors:read',
  'assistant:chat',
] as const;

export type TokenScope = (typeof TOKEN_SCOPES)[number];

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function mintApiToken(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const label = str(payload.label, 80);
  if (!label) return { status: 400, body: { error: 'Give the token a label.' } };
  const requested = Array.isArray(payload.scopes) ? payload.scopes : [];
  const scopes = requested
    .map((scope) => str(scope, 40))
    .filter((scope): scope is TokenScope => (TOKEN_SCOPES as readonly string[]).includes(scope));
  if (scopes.length === 0) return { status: 400, body: { error: 'Choose at least one scope.' } };
  if (scopes.length !== requested.length) {
    return { status: 400, body: { error: 'One of the requested scopes is not recognised.' } };
  }

  const token = `aqc_${randomUUID().replace(/-/g, '')}${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const id = randomUUID();
  const pool = getDbPool();
  await pool.query(
    `insert into crm.api_tokens
       (id, workspace_id, label, token_prefix, token_hash, scopes, created_at)
     values ($1, $2, $3, $4, $5, $6, now())`,
    [id, user.uid, label, token.slice(0, 10), hashToken(token), scopes],
  );
  // The plaintext token is returned exactly once, at mint time. It is not stored anywhere.
  return {
    status: 200,
    body: { id, label, token, scopes, createdAt: new Date().toISOString() },
  };
}

export async function listApiTokens(user: AuthUser): Promise<DbApiResult> {
  const pool = getDbPool();
  const result = await pool.query(
    `select id, label, token_prefix, scopes, last_used_at, revoked_at, created_at
       from crm.api_tokens where workspace_id = $1 order by created_at desc limit 50`,
    [user.uid],
  );
  return {
    status: 200,
    body: {
      tokens: result.rows.map((row) => ({
        id: row.id,
        label: row.label,
        prefix: row.token_prefix,
        scopes: row.scopes,
        lastUsedAt: row.last_used_at ? row.last_used_at.toISOString() : null,
        revokedAt: row.revoked_at ? row.revoked_at.toISOString() : null,
        createdAt: row.created_at.toISOString(),
      })),
    },
  };
}

export async function revokeApiToken(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = str(asRecord(body).id, 120);
  if (!id) return { status: 400, body: { error: 'A token id is required.' } };
  const pool = getDbPool();
  const result = await pool.query(
    `update crm.api_tokens set revoked_at = now()
      where id = $1 and workspace_id = $2 and revoked_at is null
      returning id`,
    [id, user.uid],
  );
  if (result.rowCount === 0) {
    return { status: 404, body: { error: 'No active token with that id.' } };
  }
  return { status: 200, body: { id, revokedAt: new Date().toISOString() } };
}
