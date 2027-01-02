/**
 * The assistant's server side.
 *
 * Everything the browser cannot be trusted with lives here: provider keys (sealed at rest, never
 * returned), the model catalogues, the model calls, and the proposals the model is allowed to make.
 * The browser sees a masked key hint, catalogues, the assistant's text and pending proposals.
 *
 * Two rules are enforced structurally, not by discipline:
 *
 *   - The tool registry (assistantTools.ts) has no apply permission, and nothing in this module
 *     writes to a business table. A proposal is a row in crm.assistant_proposals and nothing else.
 *   - A request never moves to a provider the owner did not allow: fallback happens only for a
 *     provider whose `allow_fallback` is set, and the answer says which provider actually replied.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, runGlobalSearch, type AuthUser, type DbApiResult } from './db.js';
import { findProposableTool, permissionSummary, toolSchemas, validateToolCall } from './assistantTools.js';
import {
  autoFreeModel,
  chatWithProvider,
  classifyFailure,
  estimateCostUsd,
  isSelectable,
  listProviderModels,
  probeProviderModels,
  providerBaseUrl,
  testProviderConnection,
  validateBaseUrl,
  type ProviderConfig,
  type ProviderKind,
  type ProviderModel,
} from './providers.js';
import type { AccountStatus, ChatMessage } from './openrouter.js';
import { TOKEN_SCOPES, TOKEN_PREFIX, hashToken, type TokenScope } from './tokenAuth.js';
import { composeSystem } from './assistantPrompt.js';
import { JOB_DEFINITIONS, isRealJob, type RealJob } from './assistantJobs.js';
import { loadSkillsForPrompt } from './assistantSkills.js';
import { enrichFromWebsite, newSession, type FetchSession } from './webTools.js';
import { renderSkillsForPrompt, selectSkills } from './skills.js';
import { encryptionConfigured, openSecret, sealSecret } from './secretBox.js';
import { WEB_SOURCE_TOOL } from './webSearch.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

export const FREE_TIER = { perDayNew: 50, perMinute: 20, perDayWithCredits: 1000 };

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

interface SettingsRow {
  provider_id: string | null;
  model_id: string | null;
  enabled: boolean;
}

interface ProviderRow {
  id: string;
  kind: ProviderKind;
  label: string;
  base_url: string | null;
  key_ciphertext: string | null;
  key_hint: string | null;
  key_saved_at: Date | null;
  models: ProviderModel[];
  models_fetched_at: Date | null;
  allow_fallback: boolean;
  enabled: boolean;
  created_at: Date;
  last_test_at: Date | null;
  last_test_ok: boolean | null;
  last_test_error: string | null;
  last_test_model: string | null;
  last_test_latency_ms: number | null;
}

async function loadSettings(workspaceId: string): Promise<SettingsRow | null> {
  const result = await getDbPool().query<SettingsRow>(
    `select provider_id, model_id, enabled from crm.assistant_settings where workspace_id = $1`,
    [workspaceId],
  );
  return result.rows[0] ?? null;
}

async function loadProviders(workspaceId: string): Promise<ProviderRow[]> {
  const result = await getDbPool().query<ProviderRow>(
    `select id, kind, label, base_url, key_ciphertext, key_hint, key_saved_at, models,
            models_fetched_at, allow_fallback, enabled, created_at,
            last_test_at, last_test_ok, last_test_error, last_test_model, last_test_latency_ms
       from crm.assistant_providers
      where workspace_id = $1
      order by created_at asc`,
    [workspaceId],
  );
  return result.rows.map((row) => ({
    ...row,
    models: Array.isArray(row.models) ? (row.models as ProviderModel[]) : [],
  }));
}

function providerConfig(row: ProviderRow, key: string): ProviderConfig {
  return {
    id: row.id,
    kind: row.kind,
    label: row.label,
    baseUrl: row.base_url,
    key,
  };
}

function publicProvider(row: ProviderRow) {
  return {
    id: row.id,
    kind: row.kind,
    label: row.label,
    baseUrl: row.base_url ?? providerBaseUrl(providerConfig(row, '')),
    hasKey: Boolean(row.key_ciphertext),
    keyHint: row.key_hint,
    keySavedAt: row.key_saved_at ? row.key_saved_at.toISOString() : null,
    modelsCount: row.models.length,
    modelsFetchedAt: row.models_fetched_at ? row.models_fetched_at.toISOString() : null,
    allowFallback: row.allow_fallback,
    enabled: row.enabled,
    createdAt: row.created_at.toISOString(),
    lastTest: row.last_test_at
      ? {
          at: row.last_test_at.toISOString(),
          ok: row.last_test_ok === true,
          error: row.last_test_error,
          modelId: row.last_test_model,
          latencyMs: row.last_test_latency_ms,
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// Settings and providers
// ---------------------------------------------------------------------------

let accountCache: { at: number; providerId: string; account: AccountStatus | null } | null = null;

async function accountStatus(row: ProviderRow): Promise<AccountStatus | null> {
  if (row.kind !== 'openrouter' || !row.key_ciphertext) return null;
  const now = Date.now();
  if (accountCache && accountCache.providerId === row.id && now - accountCache.at < 60_000) {
    return accountCache.account;
  }
  let account: AccountStatus | null = null;
  try {
    const { fetchAccount } = await import('./openrouter.js');
    account = await fetchAccount(openSecret(row.key_ciphertext));
  } catch {
    account = null;
  }
  accountCache = { at: now, providerId: row.id, account };
  return account;
}

export async function getAssistantSettings(user: AuthUser): Promise<DbApiResult> {
  const [settings, providers] = await Promise.all([
    loadSettings(user.uid),
    loadProviders(user.uid),
  ]);
  const active =
    providers.find((row) => row.id === settings?.provider_id) ??
    providers.find((row) => row.enabled) ??
    null;
  const account = active ? await accountStatus(active) : null;
  return {
    status: 200,
    body: {
      providerId: active?.id ?? null,
      modelId: settings?.model_id ?? null,
      enabled: settings?.enabled ?? true,
      providers: providers.map(publicProvider),
      hasKey: Boolean(active?.key_ciphertext),
      keyHint: active?.key_hint ?? null,
      keySavedAt: active?.key_saved_at ? active.key_saved_at.toISOString() : null,
      encryptionConfigured: encryptionConfigured(),
      freeTier: FREE_TIER,
      account,
      permissions: permissionSummary(),
    },
  };
}

export async function updateAssistantSettings(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const providerId = payload.providerId === undefined ? undefined : str(payload.providerId, 120) || null;
  const modelId = payload.modelId === undefined ? undefined : str(payload.modelId, 200) || null;
  const enabled = typeof payload.enabled === 'boolean' ? payload.enabled : undefined;
  await getDbPool().query(
    `insert into crm.assistant_settings (workspace_id, provider_id, model_id, enabled, updated_at)
     values ($1, $2, $3, coalesce($4, true), now())
     on conflict (workspace_id) do update set
       provider_id = coalesce($2, crm.assistant_settings.provider_id),
       model_id = coalesce($3, crm.assistant_settings.model_id),
       enabled = coalesce($4, crm.assistant_settings.enabled),
       updated_at = now()`,
    [user.uid, providerId ?? null, modelId ?? null, enabled ?? null],
  );
  return getAssistantSettings(user);
}

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------

function providerKind(value: unknown): ProviderKind {
  return value === 'openrouter' ? 'openrouter' : 'openai_compatible';
}

/**
 * Try a provider before it is saved. Nothing is written: the owner sees the model count, the reply
 * and the latency, and decides whether to keep it.
 */
export async function testAssistantProvider(
  user: AuthUser,
  body: unknown,
  fetcher: typeof fetch = fetch,
): Promise<DbApiResult> {
  const payload = asRecord(body);
  const kind = providerKind(payload.kind);
  const label = str(payload.label, 60) || (kind === 'openrouter' ? 'OpenRouter' : '');
  const key = str(payload.key, 400);
  if (!key) return { status: 400, body: { error: 'A provider key is required to test.' } };

  let baseUrl: string | null = null;
  if (kind === 'openai_compatible') {
    const validated = validateBaseUrl(str(payload.baseUrl, 300));
    if (!validated.ok) return { status: 400, body: { error: validated.error } };
    baseUrl = validated.url;
  }
  const test = await testProviderConnection(
    { id: 'test', kind, label: label || 'provider', baseUrl, key },
    fetcher,
  );
  return { status: 200, body: test };
}

/**
 * Create or update a provider. A new provider is tested first and only stored when it answers, so
 * the list never holds a provider that was never proven to work. The key is sealed and the response
 * carries a masked hint only.
 */
export async function saveAssistantProvider(
  user: AuthUser,
  body: unknown,
  fetcher: typeof fetch = fetch,
): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = str(payload.id, 120);
  const kind = providerKind(payload.kind);
  const label = str(payload.label, 60) || (kind === 'openrouter' ? 'OpenRouter' : '');
  if (!label) return { status: 400, body: { error: 'Give the provider a name.' } };
  if (!encryptionConfigured()) {
    return {
      status: 503,
      body: {
        error:
          'The server has no encryption key configured (ASSISTANT_ENCRYPTION_KEY), so a provider key cannot be stored safely.',
      },
    };
  }

  let baseUrl: string | null = null;
  if (kind === 'openai_compatible') {
    const validated = validateBaseUrl(str(payload.baseUrl, 300));
    if (!validated.ok) return { status: 400, body: { error: validated.error } };
    baseUrl = validated.url;
  } else {
    baseUrl = providerBaseUrl({ id, kind, label, baseUrl: null, key: '' });
  }

  const existing = id ? (await loadProviders(user.uid)).find((row) => row.id === id) ?? null : null;
  if (id && !existing) return { status: 404, body: { error: 'No provider with that id.' } };
  const incomingKey = str(payload.key, 400);
  let key: string;
  if (incomingKey) key = incomingKey;
  else if (existing?.key_ciphertext) {
    try {
      key = openSecret(existing.key_ciphertext);
    } catch {
      return { status: 500, body: { error: 'The saved key cannot be read; enter it again.' } };
    }
  } else {
    return { status: 400, body: { error: 'A provider key is required.' } };
  }

  const config: ProviderConfig = { id: id || randomUUID(), kind, label, baseUrl, key };
  const test = await testProviderConnection(config, fetcher, { testModel: str(payload.testModel, 200) || undefined });
  if (!test.ok) {
    return {
      status: 422,
      body: {
        error: test.error ?? 'The provider did not answer a test call.',
        test,
      },
    };
  }

  const listed = await listProviderModels(config, fetcher).catch(() => [] as ProviderModel[]);
  // A catalogue is not proof: probe a small batch now, and the rest on refresh. The model the
  // connection test just answered is probed first so the owner has something selectable at once.
  const models = await probeProviderModels(config, listed, {
    max: 5,
    only: test.modelId ? [test.modelId] : undefined,
    fetcher,
  }).catch(() => listed);
  const providerId = id || config.id;
  const sealed = sealSecret(key);
  const hint = `${key.slice(0, 8)}…${key.slice(-4)}`;
  await getDbPool().query(
    `insert into crm.assistant_providers
       (id, workspace_id, kind, label, base_url, key_ciphertext, key_hint, key_saved_at,
        models, models_fetched_at, allow_fallback, enabled, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, now(), $8::jsonb, now(), $9, true, now())
     on conflict (id) do update set
       kind = excluded.kind,
       label = excluded.label,
       base_url = excluded.base_url,
       key_ciphertext = excluded.key_ciphertext,
       key_hint = excluded.key_hint,
       key_saved_at = now(),
       models = excluded.models,
       models_fetched_at = now(),
       allow_fallback = excluded.allow_fallback,
       updated_at = now()
     where crm.assistant_providers.workspace_id = $2`,
    [
      providerId,
      user.uid,
      kind,
      label,
      baseUrl,
      sealed,
      hint,
      JSON.stringify(models),
      typeof payload.allowFallback === 'boolean' ? payload.allowFallback : false,
    ],
  );

  await recordTest(user.uid, providerId, test);
  const settings = await loadSettings(user.uid);
  if (!settings?.provider_id) {
    await getDbPool().query(
      `insert into crm.assistant_settings (workspace_id, provider_id, updated_at)
       values ($1, $2, now())
       on conflict (workspace_id) do update set provider_id = excluded.provider_id, updated_at = now()`,
      [user.uid, providerId],
    );
  }
  return { status: 200, body: { ...test, providerId, keyHint: hint, modelsCount: models.length } };
}

async function recordTest(
  workspaceId: string,
  providerId: string,
  test: { ok: boolean; error: string | null; modelId: string | null; latencyMs: number },
) {
  await getDbPool().query(
    `update crm.assistant_providers
        set last_test_at = now(), last_test_ok = $3, last_test_error = $4, last_test_model = $5, last_test_latency_ms = $6
      where id = $1 and workspace_id = $2`,
    [providerId, workspaceId, test.ok, test.ok ? null : (test.error ?? 'failed').slice(0, 300), test.modelId, test.latencyMs],
  );
}

/** Test a saved provider with its stored key and keep the outcome on the card. */
export async function retestAssistantProvider(
  user: AuthUser,
  body: unknown,
  fetcher: typeof fetch = fetch,
): Promise<DbApiResult> {
  const id = str(asRecord(body).id, 120);
  const row = (await loadProviders(user.uid)).find((entry) => entry.id === id);
  if (!row) return { status: 404, body: { error: 'No provider with that id.' } };
  if (!row.key_ciphertext) return { status: 409, body: { error: 'This provider has no key saved.' } };
  let key: string;
  try {
    key = openSecret(row.key_ciphertext);
  } catch {
    return { status: 500, body: { error: 'The saved key cannot be read with the current server encryption key. Save it again.' } };
  }
  const test = await testProviderConnection(providerConfig(row, key), fetcher);
  await recordTest(user.uid, id, test);
  return { status: 200, body: { ok: test.ok, error: test.ok ? null : test.error, modelId: test.modelId, latencyMs: test.latencyMs, at: new Date().toISOString() } };
}

export async function setProviderOptions(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = str(payload.id, 120);
  if (!id) return { status: 400, body: { error: 'A provider id is required.' } };
  const result = await getDbPool().query(
    `update crm.assistant_providers
        set allow_fallback = coalesce($3, allow_fallback),
            enabled = coalesce($4, enabled),
            updated_at = now()
      where id = $1 and workspace_id = $2
      returning id`,
    [
      id,
      user.uid,
      typeof payload.allowFallback === 'boolean' ? payload.allowFallback : null,
      typeof payload.enabled === 'boolean' ? payload.enabled : null,
    ],
  );
  if (result.rowCount === 0) return { status: 404, body: { error: 'No provider with that id.' } };
  return { status: 200, body: { id } };
}

export async function deleteAssistantProvider(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = str(asRecord(body).id, 120);
  if (!id) return { status: 400, body: { error: 'A provider id is required.' } };
  await getDbPool().query(
    `delete from crm.assistant_providers where id = $1 and workspace_id = $2`,
    [id, user.uid],
  );
  return { status: 200, body: { id, deleted: true } };
}

/** Refresh one provider's catalogue from the provider itself. */
export async function refreshProviderModels(
  user: AuthUser,
  body: unknown,
  fetcher: typeof fetch = fetch,
): Promise<DbApiResult> {
  const id = str(asRecord(body).id, 120);
  const row = (await loadProviders(user.uid)).find((entry) => entry.id === id);
  if (!row) return { status: 404, body: { error: 'No provider with that id.' } };
  if (!row.key_ciphertext) return { status: 409, body: { error: 'This provider has no key saved.' } };
  let key: string;
  try {
    key = openSecret(row.key_ciphertext);
  } catch {
    return { status: 500, body: { error: 'The saved key cannot be read; save it again.' } };
  }
  let models: ProviderModel[];
  try {
    models = await listProviderModels(providerConfig(row, key), fetcher);
  } catch (err) {
    return {
      status: 502,
      body: { error: err instanceof Error ? err.message : 'Could not read the model list.' },
    };
  }
  // Keep the probe results already known, then probe the next batch of unprobed models.
  const previous = new Map(row.models.map((model) => [model.id, model]));
  const merged = models.map((model) => {
    const before = previous.get(model.id);
    return before?.probe ? { ...model, probe: before.probe } : model;
  });
  const probed = await probeProviderModels(providerConfig(row, key), merged, { max: 8, fetcher });
  await getDbPool().query(
    `update crm.assistant_providers
        set models = $3::jsonb, models_fetched_at = now(), updated_at = now()
      where id = $1 and workspace_id = $2`,
    [id, user.uid, JSON.stringify(probed)],
  );
  return {
    status: 200,
    body: {
      id,
      modelsCount: probed.length,
      selectable: probed.filter(isSelectable).length,
      unprobed: probed.filter((model) => !model.probe).length,
    },
  };
}

/** Every enabled provider's models, in one list the picker can group by provider. */
export async function getAssistantModels(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const force = asRecord(body).force === true;
  const providers = (await loadProviders(user.uid)).filter((row) => row.enabled);
  if (providers.length === 0) {
    return {
      status: 200,
      body: { groups: [], counts: { total: 0, free: 0, paid: 0 }, providers: [] },
    };
  }
  const groups: Array<{ providerId: string; providerLabel: string; models: ProviderModel[] }> = [];
  let fetchedAt: string | null = null;
  for (const row of providers) {
    let models = row.models;
    if (force || models.length === 0) {
      if (!row.key_ciphertext) continue;
      try {
        models = await listProviderModels(providerConfig(row, openSecret(row.key_ciphertext)));
        await getDbPool().query(
          `update crm.assistant_providers
              set models = $3::jsonb, models_fetched_at = now()
            where id = $1 and workspace_id = $2`,
          [row.id, user.uid, JSON.stringify(models)],
        );
        fetchedAt = new Date().toISOString();
      } catch {
        models = row.models;
      }
    }
    const withAlias =
      row.kind === 'openrouter' && !models.some((model) => model.id === 'openrouter/free')
        ? [autoFreeModel(providerConfig(row, '')), ...models]
        : models;
    groups.push({
      providerId: row.id,
      providerLabel: row.label,
      models: withAlias.map((model) => ({
        ...model,
        providerId: row.id,
        providerLabel: row.label,
      })),
    });
  }
  const all = groups.flatMap((group) => group.models);
  return {
    status: 200,
    body: {
      groups,
      fetchedAt: fetchedAt ?? (providers[0]?.models_fetched_at?.toISOString() ?? null),
      counts: {
        total: all.length,
        free: all.filter((model) => model.priceKnown && model.free).length,
        paid: all.filter((model) => model.priceKnown && !model.free).length,
        unpriced: all.filter((model) => !model.priceKnown).length,
      },
      providers: providers.map(publicProvider),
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

/** A provider, its decrypted key and one selectable model, resolved for a single server-side call. */
export async function resolveModelForCall(workspaceId: string, providerId: string, modelId: string) {
  const row = (await loadProviders(workspaceId)).find((entry) => entry.id === providerId);
  if (!row || !row.key_ciphertext) return { ok: false as const, status: 409, error: 'This provider has no key saved.' };
  let key: string;
  try {
    key = openSecret(row.key_ciphertext);
  } catch {
    return { ok: false as const, status: 500, error: 'The saved key cannot be read; save it again.' };
  }
  const config = providerConfig(row, key);
  const model =
    row.models.find((entry) => entry.id === modelId) ??
    (row.kind === 'openrouter' && modelId === 'openrouter/free' ? autoFreeModel(config) : null);
  if (!model) return { ok: false as const, status: 400, error: 'Unknown model for this provider.' };
  if (model.probe && model.probe.status !== 'ok') return { ok: false as const, status: 409, error: 'This model did not pass its last probe.' };
  return { ok: true as const, config, model, label: row.label };
}

function isCongestion(status: number, error: string | null): boolean {
  if (status === 429) return true;
  // A degraded provider (503 high demand, 502) is transient: the fallback exists for this.
  if (status === 502 || status === 503 || status === 504) return true;
  if (!error) return false;
  return /rate.?limit|temporarily rate-limited|shared pool|no available (free )?model|quota/i.test(error);
}

export const SKILL_BUDGET_TOKENS = 1500;

/**
 * What the server loads for a job before the model is called. All of it is read from this
 * workspace only. The search job searches the owner's own data and nothing on the internet.
 */
async function jobContext(user: AuthUser, job: RealJob | null, lastUserText: string, companyId: string): Promise<string> {
  if (job === 'dev_help') return '';
  if (job === 'search') {
    const found = await runGlobalSearch(user, { query: lastUserText.replace(/^(دوّر|دور|ابحث)\s+(على|عن)\s+/u, '') });
    const results = ((found.body as { results?: Array<{ type: string; label: string; secondary?: string }> }).results ?? []).slice(0, 10);
    const typeAr: Record<string, string> = { company: 'شركة', contact: 'جهة اتصال', opportunity: 'فرصة' };
    return results.length === 0
      ? 'نتائج البحث: لا شيء.'
      : `نتائج البحث:\n${results.map((r) => `- ${typeAr[r.type] ?? r.type}: ${r.label}${r.secondary ? ` (${r.secondary})` : ''}`).join('\n')}`;
  }
  const snapshot = await crmSnapshot(user.uid);
  if (!companyId || (job !== 'email_draft' && job !== 'support_reply')) return snapshot;
  const pool = getDbPool();
  const company = await pool.query<{ name_ar: string | null; name_en: string | null; region_label: string | null }>(
    `select name_ar, name_en, region_label from crm.companies where id = $1 and workspace_id = $2 and is_deleted = false`,
    [companyId, user.uid],
  );
  if (!company.rows[0]) return snapshot;
  // Names only: contact details (email, phone, title) are not needed to draft a reply and must not
  // reach a token that holds only assistant:chat without the corresponding read scopes.
  const contacts = await pool.query<{ full_name: string | null }>(
    `select full_name from crm.contacts where company_id = $1 and workspace_id = $2 and is_deleted = false order by created_at asc limit 5`,
    [companyId, user.uid],
  );
  const row = company.rows[0];
  return [
    snapshot,
    `الشركة: ${row.name_ar ?? row.name_en ?? ''}${row.region_label ? ` (${row.region_label})` : ''}`,
    ...contacts.rows
      .map((c) => c.full_name)
      .filter((name): name is string => Boolean(name))
      .map((name) => `جهة اتصال: ${name}`),
  ].join('\n');
}

interface ChatBody {
  conversationId?: unknown;
  providerId?: unknown;
  modelId?: unknown;
  messages?: unknown;
  job?: unknown;
  companyId?: unknown;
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
  if (settings && settings.enabled === false) {
    return { status: 409, body: { error: 'The assistant is switched off.' } };
  }
  const providers = await loadProviders(user.uid);
  const requested = str(payload.providerId, 120);
  const primary =
    providers.find((row) => row.id === requested) ??
    providers.find((row) => row.id === settings?.provider_id) ??
    providers.find((row) => row.enabled) ??
    null;
  if (!primary) {
    return { status: 409, body: { error: 'No model provider is configured yet.' } };
  }
  if (!primary.key_ciphertext) {
    return { status: 409, body: { error: 'This provider has no key saved yet.' } };
  }

  let primaryKey: string;
  try {
    primaryKey = openSecret(primary.key_ciphertext);
  } catch {
    return {
      status: 500,
      body: { error: 'The saved key cannot be read with the current server encryption key. Save it again.' },
    };
  }

  const modelEntry =
    primary.models.find((model) => model.id === modelId) ??
    (primary.kind === 'openrouter' && modelId === 'openrouter/free'
      ? autoFreeModel(providerConfig(primary, primaryKey))
      : null);
  if (!modelEntry) {
    return {
      status: 400,
      body: { error: 'هذا الموديل غير موجود في كتالوج المزوّد. اختر موديلاً من القائمة.' },
    };
  }
  // A model the probe found unavailable is refused before a request is spent on it.
  if (modelEntry.probe && modelEntry.probe.status !== 'ok') {
    return {
      status: 409,
      body: {
        error:
          modelEntry.probe.status === 'unavailable'
            ? 'هذا الموديل غير متاح لحسابك عند المزوّد. اختر موديلاً آخر.'
            : 'هذا الموديل لم يستجب في آخر تحقق. أعد التحقق أو اختر موديلاً آخر.',
      },
    };
  }

  const job: RealJob | null = isRealJob(payload.job) ? payload.job : null;
  const lastUserText = [...history].reverse().find((message) => message.role === 'user')?.content ?? '';
  let context = '';
  try {
    context = await jobContext(user, job, lastUserText, str(payload.companyId, 120));
  } catch {
    context = '';
  }
  // Only the skills relevant to this request enter the prompt, inside a token budget.
  let selection: ReturnType<typeof selectSkills<Awaited<ReturnType<typeof loadSkillsForPrompt>>[number]>> | null = null;
  try {
    selection = selectSkills(await loadSkillsForPrompt(user.uid), {
      job: job ?? 'any',
      text: lastUserText,
      budgetTokens: SKILL_BUDGET_TOKENS,
    });
  } catch {
    selection = null;
  }
  const messages = [
    {
      role: 'system' as const,
      content: composeSystem({
        job,
        context,
        skillsText: selection ? renderSkillsForPrompt(selection.chosen) : '',
      }),
    },
    ...history,
  ];
  const jobTools = job ? JOB_DEFINITIONS[job].tools : undefined;

  let answeredBy = {
    providerId: primary.id,
    providerLabel: primary.label,
    modelId: modelEntry.id,
    modelName: modelEntry.name,
  };
  let usedProvider = primary;
  let usedModel = modelEntry;
  let result = await chatWithProvider(
    providerConfig(primary, primaryKey),
    { model: modelEntry.id, messages, tools: toolSchemas(jobTools) },
    fetcher,
  );
  let fellBackFrom: string | null = null;

  // A fallback moves the request to another provider the owner has explicitly allowed. It happens
  // once, and the answer carries which provider replied so nothing moves silently.
  if (!result.ok && isCongestion(result.status, result.error)) {
    const fallback = providers.find(
      (row) => row.id !== primary.id && row.enabled && row.allow_fallback && row.key_ciphertext,
    );
    if (fallback) {
      let fallbackKey: string | null = null;
      try {
        fallbackKey = openSecret(fallback.key_ciphertext as string);
      } catch {
        fallbackKey = null;
      }
      const candidate =
        fallback.models.find((model) => model.priceKnown && model.free) ?? fallback.models[0];
      if (fallbackKey && candidate) {
        const second = await chatWithProvider(
          providerConfig(fallback, fallbackKey),
          { model: candidate.id, messages, tools: toolSchemas(jobTools) },
          fetcher,
        );
        if (second.ok) {
          fellBackFrom = `${primary.label} · ${modelEntry.name}`;
          result = second;
          usedProvider = fallback;
          usedModel = candidate;
          answeredBy = {
            providerId: fallback.id,
            providerLabel: fallback.label,
            modelId: candidate.id,
            modelName: candidate.name,
          };
        }
      }
    }
  }

  const pool = getDbPool();
  const lastUser = [...history].reverse().find((message) => message.role === 'user');
  await pool.query(
    `insert into crm.assistant_messages (id, workspace_id, conversation_id, role, content, model_id)
     values ($1, $2, $3, 'user', $4, $5)`,
    [randomUUID(), user.uid, conversationId, lastUser?.content ?? '', modelId],
  );

  if (!result.ok && classifyFailure(result.status) === 'unavailable') {
    const marked = usedProvider.models.map((model) =>
      model.id === usedModel.id
        ? {
            ...model,
            probe: {
              status: 'unavailable' as const,
              at: new Date().toISOString(),
              latencyMs: null,
              error: result.error,
            },
          }
        : model,
    );
    await pool.query(
      `update crm.assistant_providers set models = $3::jsonb, updated_at = now()
        where id = $1 and workspace_id = $2`,
      [usedProvider.id, user.uid, JSON.stringify(marked)],
    );
  }

  if (!result.ok) {
    const congested = isCongestion(result.status, result.error);
    const unavailable = classifyFailure(result.status) === 'unavailable';
    const message = unavailable
      ? 'هذا الموديل لم يعد متاحًا لحسابك عند المزوّد، وتم تعليمه غير متاح. اختر موديلاً آخر.'
      : congested
        ? 'المزوّد مزدحم الآن أو وصلت لحد الطلبات، وليس في إعداداتك خطأ. جرّب بعد دقيقة، أو اختر موديلاً آخر.'
        : result.error;
    await pool.query(
      `insert into crm.assistant_messages
         (id, workspace_id, conversation_id, role, content, model_id, provider_id, provider_label, error)
       values ($1, $2, $3, 'assistant', '', $4, $5, $6, $7)`,
      [randomUUID(), user.uid, conversationId, modelId, usedProvider.id, usedProvider.label, message],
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

  const cost = estimateCostUsd(usedModel, result.usage);
  const assistantMessageId = randomUUID();
  await pool.query(
    `insert into crm.assistant_messages
       (id, workspace_id, conversation_id, role, content, model_id, provider_id, provider_label,
        prompt_tokens, completion_tokens, estimated_cost_usd)
     values ($1, $2, $3, 'assistant', $4, $5, $6, $7, $8, $9, $10)`,
    [
      assistantMessageId,
      user.uid,
      conversationId,
      result.text,
      usedModel.id,
      usedProvider.id,
      usedProvider.label,
      result.usage.promptTokens,
      result.usage.completionTokens,
      cost,
    ],
  );

  const proposals = await storeProposals(
    user.uid,
    conversationId,
    assistantMessageId,
    result.toolCalls,
  );
  const account = await accountStatus(primary);

  return {
    status: 200,
    body: {
      conversationId,
      messageId: assistantMessageId,
      text: result.text,
      usage: result.usage,
      rateLimit: result.rateLimit,
      account,
      answeredBy,
      fellBackFrom,
      estimatedCostUsd: cost,
      fromReasoning: result.fromReasoning,
      finishReason: result.finishReason,
      proposals,
      job,
      skillsUsed: (selection?.chosen ?? []).map((entry) => ({
        slug: entry.skill.slug,
        title: entry.skill.title,
        version: entry.skill.version,
      })),
    },
  };
}


export interface ProposalTarget {
  mode: 'new' | 'update';
  entity: 'company' | 'contact' | 'opportunity' | 'email';
  id: string | null;
  name: string | null;
  href: string | null;
  before: Record<string, string | null>;
}

const COMPANY_BEFORE: Record<string, string> = { nameAr: 'name_ar', phone: 'phone', website: 'website' };

/**
 * The record a proposal is about, so the owner can trace it: its name, a link, and for an update
 * the values it would replace. A create says so. A record that does not exist in this workspace
 * comes back with no name rather than a guess.
 */
export /** Whether a company id belongs to this workspace, checked before a proposal may name it. */
async function companyInWorkspace(workspaceId: string, companyId: unknown): Promise<boolean> {
  if (typeof companyId !== 'string' || !companyId) return false;
  const found = await getDbPool().query(
    'select 1 from crm.companies where id = $1 and workspace_id = $2',
    [companyId, workspaceId],
  );
  return Boolean(found.rowCount);
}

export async function describeProposalTarget(
  workspaceId: string,
  tool: string,
  payload: Record<string, unknown>,
): Promise<ProposalTarget> {
  const entity: ProposalTarget['entity'] =
    tool.endsWith('contact') ? 'contact' : tool === 'create_opportunity' ? 'opportunity' : tool === 'draft_email' ? 'email' : 'company';
  const companyId = typeof payload.companyId === 'string' ? payload.companyId : null;
  const isUpdate = tool === 'update_company' || tool === 'enrich_company';
  const result: ProposalTarget = {
    mode: isUpdate ? 'update' : 'new',
    entity: isUpdate ? 'company' : entity,
    id: isUpdate ? companyId : null,
    name: null,
    href: null,
    before: {},
  };
  if (!companyId) return result;
  const row = (
    await getDbPool().query<Record<string, string | null>>(
      `select name_ar, name_en, phone, website, email from crm.companies where id = $1 and workspace_id = $2 and is_deleted = false`,
      [companyId, workspaceId],
    )
  ).rows[0];
  if (!row) return result;
  result.name = row.name_ar ?? row.name_en ?? null;
  if (isUpdate) result.href = `/companies/${companyId}`;
  if (tool === 'update_company') {
    for (const [field, column] of Object.entries(COMPANY_BEFORE)) {
      if (field in payload) result.before[field] = row[column] ?? null;
    }
  }
  if (tool === 'enrich_company') {
    const fields = (payload.fields ?? {}) as Record<string, unknown>;
    if ('phone' in fields) result.before.phone = row.phone ?? null;
    if ('email' in fields) result.before.email = row.email ?? null;
  }
  return result;
}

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
    const name = str(call?.name, 80);
    const tool = findProposableTool(name);
    if (!tool) continue;
    const validation = validateToolCall(name, call.arguments ?? {});
    const id = randomUUID();
    if (!validation.ok) {
      stored.push({ id, tool: name, error: validation.error, status: 'rejected' });
      continue;
    }
    // A proposal may only target a company in this workspace; a foreign id is dropped silently.
    if ('companyId' in validation.value && !(await companyInWorkspace(workspaceId, validation.value.companyId))) {
      continue;
    }
    await pool.query(
      `insert into crm.assistant_proposals
         (id, workspace_id, conversation_id, message_id, tool, summary, payload, status)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb, 'proposed')`,
      [id, workspaceId, conversationId, messageId, name, validation.summary, JSON.stringify(validation.value)],
    );
    stored.push({
      id,
      tool: name,
      summary: validation.summary,
      permission: tool?.permission ?? 'propose',
      payload: validation.value,
      status: 'proposed',
      target: await describeProposalTarget(workspaceId, name, validation.value),
    });
  }
  return stored;
}

// ---------------------------------------------------------------------------
// Proposals
// ---------------------------------------------------------------------------

export async function listProposals(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const status = str(asRecord(body).status, 20);
  const result = await getDbPool().query(
    `select id, conversation_id, message_id, tool, summary, payload, status, decided_at,
            applied_at, result, created_at
       from crm.assistant_proposals
      where workspace_id = $1 and ($2 = '' or status = $2) and tool <> $3
      order by created_at desc limit 100`,
    [user.uid, status, WEB_SOURCE_TOOL],
  );
  const targets = await Promise.all(
    result.rows.map((row) => describeProposalTarget(user.uid, row.tool, (row.payload ?? {}) as Record<string, unknown>)),
  );
  return {
    status: 200,
    body: {
      proposals: result.rows.map((row, index) => ({
        target: targets[index],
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
        // A failed application leaves the proposal approved and the reason on it, so the card
        // still shows why after a reload.
        error:
          row.result && typeof row.result === 'object' && typeof row.result.error === 'string'
            ? row.result.error
            : null,
        errorCode:
          row.result && typeof row.result === 'object' && typeof row.result.errorCode === 'string'
            ? row.result.errorCode
            : null,
        createdAt: row.created_at.toISOString(),
        expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
      })),
    },
  };
}

/**
 * A proposal submitted through an API token (the Instinct integration). It goes through the same
 * registry and schema validation as the in-app assistant and lands as `proposed`; only the owner
 * deciding in the app can move it on, and applying it stays the app's action.
 */
export async function proposeViaToken(
  user: AuthUser,
  body: unknown,
  tokenId: string,
): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const name = str(payload.tool, 80);
  // Server-only tools are refused exactly like unknown ones: the caller learns nothing about them.
  if (!findProposableTool(name)) return { status: 400, body: { error: 'Unknown tool.' } };
  const validation = validateToolCall(name, payload.arguments ?? {});
  if (!validation.ok) return { status: 400, body: { error: validation.error } };
  if ('companyId' in validation.value && !(await companyInWorkspace(user.uid, validation.value.companyId))) {
    // Same answer as an unknown tool: nothing is revealed about another workspace's records.
    return { status: 400, body: { error: 'Unknown company.' } };
  }
  const id = randomUUID();
  await getDbPool().query(
    `insert into crm.assistant_proposals
       (id, workspace_id, conversation_id, message_id, tool, summary, payload, status)
     values ($1, $2, null, $3, $4, $5, $6::jsonb, 'proposed')`,
    [id, user.uid, `token:${tokenId}`, name, validation.summary, JSON.stringify(validation.value)],
  );
  return { status: 200, body: { id, tool: name, summary: validation.summary, status: 'proposed' } };
}

/**
 * The owner's decision. `applied` is never set here: applying is the app's own action on the owner's
 * press (proposalApply.ts), which sets `applied` in the same transaction as the write.
 */
export async function decideProposal(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = str(payload.id, 120);
  const decision = str(payload.decision, 20);
  if (!id) return { status: 400, body: { error: 'A proposal id is required.' } };
  if (decision !== 'approved' && decision !== 'rejected') {
    return { status: 400, body: { error: 'Decision must be approved or rejected.' } };
  }
  const result = await getDbPool().query(
    `update crm.assistant_proposals
        set status = $3, decided_at = now()
      where id = $1 and workspace_id = $2 and status = 'proposed' and tool <> $4
      returning id, status`,
    [id, user.uid, decision, WEB_SOURCE_TOOL],
  );
  if (result.rowCount === 0) {
    return { status: 404, body: { error: 'No proposal waiting with that id.' } };
  }
  return { status: 200, body: { id, status: decision } };
}

// ---------------------------------------------------------------------------
// API tokens (the Instinct integration)
// ---------------------------------------------------------------------------

export { TOKEN_SCOPES, type TokenScope };

export async function mintApiToken(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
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

  const token = `${TOKEN_PREFIX}${randomUUID().replace(/-/g, '')}${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const id = randomUUID();
  const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  // The token row and its audit row commit together: neither may exist without the other.
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    await client.query(
      `insert into crm.api_tokens
         (id, workspace_id, label, token_prefix, token_hash, scopes, expires_at, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, now())`,
      [id, user.uid, label, token.slice(0, 10), hashToken(token), scopes, expiresAt],
    );
    await auditTokenChange(client, user, 'create', id, {}, { label, scopes, prefix: token.slice(0, 10), expiresAt: expiresAt.toISOString() }, ['label', 'scopes', 'token_hash', 'expires_at']);
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
  // The plaintext token is returned exactly once, at mint time. It is stored nowhere.
  return { status: 200, body: { id, label, token, scopes, createdAt: new Date().toISOString(), expiresAt: expiresAt.toISOString() } };
}

/** The pool or one checked-out client, so the same code runs inside or outside a transaction. */
type Queryable = { query: (text: string, values?: unknown[]) => Promise<unknown> };

/**
 * Token lifecycle goes straight to `crm.api_tokens`, so it has to write its own audit row: the
 * generic write path that used to record it is no longer involved. The token value and its hash are
 * never part of the row.
 */
async function auditTokenChange(
  db: Queryable,
  user: AuthUser,
  action: 'create' | 'update',
  id: string,
  previousValues: Record<string, unknown>,
  newValues: Record<string, unknown>,
  changedFields: string[],
): Promise<void> {
  await db.query(
    `insert into crm.audit_logs
      (id, workspace_id, actor_type, actor_label, action, entity, entity_id, previous_values, new_values, changed_fields)
     values ($1, $2, 'user', $3, $4, 'api_tokens', $5, $6::jsonb, $7::jsonb, $8)`,
    [
      randomUUID(),
      user.uid,
      user.email ?? user.uid,
      action,
      id,
      JSON.stringify(previousValues),
      JSON.stringify(newValues),
      changedFields,
    ],
  );
}

export async function listApiTokens(user: AuthUser): Promise<DbApiResult> {
  const result = await getDbPool().query(
    `select id, label, token_prefix, scopes, last_used_at, revoked_at, created_at, expires_at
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
        expiresAt: row.expires_at.toISOString(),
      })),
    },
  };
}

export async function revokeApiToken(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = str(asRecord(body).id, 120);
  if (!id) return { status: 400, body: { error: 'A token id is required.' } };
  const revokedAt = new Date().toISOString();
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const result = await client.query(
      `update crm.api_tokens set revoked_at = now()
        where id = $1 and workspace_id = $2 and revoked_at is null
        returning id`,
      [id, user.uid],
    );
    if (result.rowCount === 0) {
      await client.query('rollback');
      return { status: 404, body: { error: 'No active token with that id.' } };
    }
    await auditTokenChange(client, user, 'update', id, { revoked_at: null }, { revoked_at: revokedAt }, ['revoked_at']);
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
  return { status: 200, body: { id, revokedAt } };
}

// ---------------------------------------------------------------------------
// Probing a provider's models
// ---------------------------------------------------------------------------

/**
 * Probe one model, or the next batch of unprobed ones, and store the result. A model that answers
 * 404 is marked unavailable and drops out of selection; a model that answers 503 stays selectable
 * because the provider is degraded, not the model.
 */
export async function probeAssistantProvider(
  user: AuthUser,
  body: unknown,
  fetcher: typeof fetch = fetch,
): Promise<DbApiResult> {
  const payload = asRecord(body);
  const id = str(payload.id, 120);
  const modelId = str(payload.modelId, 200);
  const row = (await loadProviders(user.uid)).find((entry) => entry.id === id);
  if (!row) return { status: 404, body: { error: 'No provider with that id.' } };
  if (!row.key_ciphertext) return { status: 409, body: { error: 'This provider has no key saved.' } };
  let key: string;
  try {
    key = openSecret(row.key_ciphertext);
  } catch {
    return { status: 500, body: { error: 'The saved key cannot be read; save it again.' } };
  }
  const config = providerConfig(row, key);
  const probed = await probeProviderModels(config, row.models, {
    max: modelId ? 1 : 8,
    only: modelId ? [modelId] : undefined,
    maxAgeMs: 0,
    fetcher,
  });
  await getDbPool().query(
    `update crm.assistant_providers set models = $3::jsonb, updated_at = now()
      where id = $1 and workspace_id = $2`,
    [id, user.uid, JSON.stringify(probed)],
  );
  return {
    status: 200,
    body: {
      id,
      modelsCount: probed.length,
      selectable: probed.filter(isSelectable).length,
      unprobed: probed.filter((model) => !model.probe).length,
      unavailable: probed.filter((model) => model.probe?.status === 'unavailable').length,
    },
  };
}

/**
 * Read one company's website and store what it states as a proposal, with the quote, source and
 * time for every field. The owner presses this for one company; nothing runs by itself. The model
 * is not involved: fields come from fixed patterns, so a page cannot instruct anything.
 */
export async function enrichCompanyFromWebsite(
  user: AuthUser,
  body: unknown,
  session: FetchSession = newSession(),
): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const companyId = str(asRecord(body).companyId, 120);
  const pool = getDbPool();
  const company = (
    await pool.query<{ name_ar: string | null; name_en: string | null; website: string | null }>(
      `select name_ar, name_en, website from crm.companies where id = $1 and workspace_id = $2 and is_deleted = false`,
      [companyId, user.uid],
    )
  ).rows[0];
  if (!company) return { status: 404, body: { error: 'No company with that id.' } };
  if (!company.website?.trim()) return { status: 422, body: { error: 'This company has no website to read.' } };

  const result = await enrichFromWebsite(company.website.trim(), session);
  const found = Object.fromEntries(Object.entries(result.fields).filter(([, field]) => field));
  if (Object.keys(found).length === 0) {
    return { status: 200, body: { proposal: null, pages: result.pages, note: 'Nothing the site states matched; no field was filled.' } };
  }
  const validation = validateToolCall('enrich_company', { companyId, website: company.website.trim(), fields: found });
  if (!validation.ok) return { status: 422, body: { error: validation.error, pages: result.pages } };
  const id = randomUUID();
  await pool.query(
    `insert into crm.assistant_proposals (id, workspace_id, conversation_id, message_id, tool, summary, payload, status)
     values ($1, $2, null, 'enrichment', 'enrich_company', $3, $4::jsonb, 'proposed')`,
    [id, user.uid, validation.summary, JSON.stringify(validation.value)],
  );
  const target = await describeProposalTarget(user.uid, 'enrich_company', validation.value);
  return { status: 200, body: { proposal: { id, summary: validation.summary, payload: validation.value, target }, pages: result.pages } };
}
