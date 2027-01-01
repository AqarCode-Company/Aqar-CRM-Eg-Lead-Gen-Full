/**
 * Two adapters, not one per vendor.
 *
 * OpenRouter is special in exactly one way: its catalogue carries per-model pricing, which is what
 * lets the picker group free and paid and show a price beside each model. Everything else that
 * speaks the OpenAI chat-completions shape (Gemini, Groq, Zhipu, SiliconFlow, Mistral, Cerebras…)
 * is the same adapter with a different base URL, so a new provider is a row in the database rather
 * than a new integration.
 *
 * What this module refuses to do: invent a price. A provider that publishes no pricing produces
 * models whose price is `null` and whose free/paid state is unknown, not zero. Guessing "free" for
 * an unpriced model is how someone spends money by accident.
 */
import { publicHostCheck, type HostCheck } from './skills.js';
import { fetchPinnedPublicHttps, resolvePublicHost } from './safeFetch.js';

import {
  AUTO_FREE_MODEL,
  chatCompletion,
  chatModels,
  fetchAccount,
  getCatalogue,
  type AccountStatus,
  type ChatMessage,
  type ChatResult,
} from './openrouter.js';

export type ProviderKind = 'openrouter' | 'openai_compatible';

export interface ProviderConfig {
  id: string;
  kind: ProviderKind;
  label: string;
  baseUrl: string | null;
  key: string;
}

/**
 * What a probe found. A catalogue entry is not proof a model works: Gemini lists
 * `models/gemini-2.5-flash` and answers it with a 404 "no longer available to new users". So a model
 * is selectable only after a probe answered, and the probe carries its own timestamp.
 */
export type ProbeStatus = 'ok' | 'unavailable' | 'transient' | 'unprobed';

export interface ModelProbe {
  status: ProbeStatus;
  at: string;
  latencyMs: number | null;
  error: string | null;
}

export interface ProviderModel {
  id: string;
  name: string;
  providerId: string;
  providerLabel: string;
  /** True only when the provider publishes a price and every part of it is zero. */
  free: boolean;
  freeSuffix: boolean;
  /** False when the provider publishes no pricing; `free` then means "unknown", not "free". */
  priceKnown: boolean;
  contextLength: number;
  maxOutputTokens: number | null;
  promptPricePerMTok: number | null;
  completionPricePerMTok: number | null;
  hasNonTokenPrice: boolean;
  inputModalities: string[];
  outputModalities: string[];
  description: string;
  /** Absent means never probed, which is not the same as unavailable. */
  probe?: ModelProbe;
}

export const DEFAULT_BASE_URLS: Record<ProviderKind, string> = {
  openrouter: 'https://openrouter.ai/api/v1',
  openai_compatible: '',
};

type Fetcher = typeof fetch;

/**
 * Provider base URLs are user-configurable, so they are an SSRF boundary. In production,
 * re-resolve the destination before every outbound call, require public HTTPS on the standard
 * port, and reject redirects rather than allowing a provider to redirect into a private network.
 */
export function safeProviderFetcher(
  fetcher: Fetcher = fetch,
  options: { hostCheck?: HostCheck; enforcePublicHost?: boolean } = {},
): Fetcher {
  const hostCheck = options.hostCheck ?? publicHostCheck;
  // Production must not let an internal caller disable SSRF checks.
  const enforcePublicHost = process.env.NODE_ENV === 'production' || options.enforcePublicHost === true;
  return async (input, init) => {
    const rawUrl = input instanceof Request ? input.url : String(input);
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new Error('Provider URL is invalid.');
    }
    if (enforcePublicHost) {
      if (process.env.NODE_ENV === 'production' && fetcher !== fetch) {
        throw new Error('Custom provider fetchers are not allowed in production.');
      }
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        (url.port !== '' && url.port !== '443')
      ) {
        throw new Error('Provider host must resolve to a public HTTPS address.');
      }
      if (fetcher === fetch) {
        const resolution = await resolvePublicHost(url.hostname);
        if (!resolution.ok || (hostCheck !== publicHostCheck && !(await hostCheck(url.hostname)))) {
          throw new Error('Provider host must resolve to a public HTTPS address.');
        }
        // DNS was validated as public above and fetchPinnedPublicHttps pins the socket to that exact result.
        // codeql[js/request-forgery]

        const response = await fetchPinnedPublicHttps(url, {
          ...init,
          redirect: 'manual',
          signal: init?.signal ?? AbortSignal.timeout(15_000),
        }, { resolution, timeoutMs: 15_000, maxBytes: 2_000_000 });
        if (response.status >= 300 && response.status < 400) {
          throw new Error('Provider redirects are not allowed.');
        }
        return response;
      }
      if (!(await hostCheck(url.hostname))) {
        throw new Error('Provider host must resolve to a public HTTPS address.');
      }
    }
    return fetcher(input, {
      ...init,
      redirect: enforcePublicHost ? 'error' : (init?.redirect ?? 'follow'),
      signal: init?.signal ?? AbortSignal.timeout(15_000),
    });
  };
}

export function providerBaseUrl(config: ProviderConfig): string {
  const raw = (config.baseUrl ?? '').trim() || DEFAULT_BASE_URLS[config.kind];
  return raw.replace(/\/+$/, '');
}

function normaliseBaseUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase());
    const localDevelopment = process.env.NODE_ENV !== 'production' && localHost;
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== 'https:' && !(localDevelopment && url.protocol === 'http:')) ||
      (localHost && !localDevelopment) ||
      (process.env.NODE_ENV === 'production' && url.port !== '' && url.port !== '443')
    ) {
      return null;
    }
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/** A base URL is accepted only when it is https (or a local host, for development). */
export function validateBaseUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const url = normaliseBaseUrl(raw);
  if (!url) return { ok: false, error: 'Base URL must be a valid https address.' };
  return { ok: true, url };
}

// ---------------------------------------------------------------------------
// Model listing
// ---------------------------------------------------------------------------

interface OpenAiModelEntry {
  id?: unknown;
  name?: unknown;
  context_length?: unknown;
  context_window?: unknown;
  description?: unknown;
}

export function normalizeOpenAiCompatibleModel(
  raw: OpenAiModelEntry,
  config: ProviderConfig,
): ProviderModel | null {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;
  const context =
    typeof raw.context_length === 'number'
      ? raw.context_length
      : typeof raw.context_window === 'number'
        ? raw.context_window
        : 0;
  return {
    id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id,
    providerId: config.id,
    providerLabel: config.label,
    // No published price: unknown, never assumed free.
    free: false,
    freeSuffix: id.endsWith(':free'),
    priceKnown: false,
    contextLength: context,
    maxOutputTokens: null,
    promptPricePerMTok: null,
    completionPricePerMTok: null,
    hasNonTokenPrice: false,
    inputModalities: ['text'],
    outputModalities: ['text'],
    description: typeof raw.description === 'string' ? raw.description.slice(0, 400) : '',
  };
}

async function listOpenAiCompatibleModels(
  config: ProviderConfig,
  fetcher: Fetcher,
): Promise<ProviderModel[]> {
  const base = providerBaseUrl(config);
  const response = await fetcher(`${base}/models`, {
    headers: { Authorization: `Bearer ${config.key}`, Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`The provider's /models returned HTTP ${response.status}`);
  }
  const payload = (await response.json()) as { data?: OpenAiModelEntry[]; models?: OpenAiModelEntry[] };
  const rows = Array.isArray(payload.data)
    ? payload.data
    : Array.isArray(payload.models)
      ? payload.models
      : [];
  const models = rows
    .map((row) => normalizeOpenAiCompatibleModel(row, config))
    .filter((model): model is ProviderModel => model !== null);
  if (models.length === 0) throw new Error('The provider returned no models');
  return models.sort((a, b) => a.name.localeCompare(b.name));
}

/** The models a provider offers, in the one shape the picker understands. */
export async function listProviderModels(
  config: ProviderConfig,
  fetcher: Fetcher = fetch,
): Promise<ProviderModel[]> {
  const safeFetch = safeProviderFetcher(fetcher);
  if (config.kind === 'openrouter') {
    const catalogue = await getCatalogue({ fetcher: safeFetch });
    return chatModels(catalogue.models).map((model) => ({
      ...model,
      providerId: config.id,
      providerLabel: config.label,
      priceKnown: true,
    }));
  }
  return listOpenAiCompatibleModels(config, safeFetch);
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

/** The automatic free target on OpenRouter: a routing alias, not a model of its own. */
export function autoFreeModel(config: ProviderConfig): ProviderModel {
  return {
    id: AUTO_FREE_MODEL,
    name: 'تلقائي (مجاني)',
    providerId: config.id,
    providerLabel: config.label,
    free: true,
    freeSuffix: false,
    priceKnown: true,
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
}

export async function chatWithProvider(
  config: ProviderConfig,
  input: {
    model: string;
    messages: ChatMessage[];
    tools?: unknown[];
    maxTokens?: number;
  },
  fetcher: Fetcher = fetch,
): Promise<ChatResult> {
  const base = providerBaseUrl(config);
  return chatCompletion({
    key: config.key,
    model: input.model,
    messages: input.messages,
    tools: input.tools,
    maxTokens: input.maxTokens,
    fetcher: safeProviderFetcher(fetcher),
    // The OpenAI-compatible surface is the same call; only the URL differs.
    baseUrl: base,
  });
}

// ---------------------------------------------------------------------------
// Probing
// ---------------------------------------------------------------------------

/** A 404 means the model is gone for this account; 429/5xx means try later. */
export function classifyFailure(status: number): ProbeStatus {
  if (status === 404) return 'unavailable';
  if (status === 400) return 'unavailable';
  return 'transient';
}

export function isSelectable(model: ProviderModel): boolean {
  return model.probe?.status === 'ok';
}

/** One minimal call. Cheap enough to run for a handful of models, never for a whole catalogue. */
export async function probeModel(
  config: ProviderConfig,
  modelId: string,
  fetcher: Fetcher = fetch,
): Promise<ModelProbe> {
  const started = Date.now();
  const result = await chatWithProvider(
    config,
    { model: modelId, messages: [{ role: 'user', content: 'ping' }], maxTokens: 4 },
    fetcher,
  );
  const at = new Date().toISOString();
  if (result.ok) {
    return { status: 'ok', at, latencyMs: Date.now() - started, error: null };
  }
  return {
    status: classifyFailure(result.status),
    at,
    latencyMs: Date.now() - started,
    error: result.error,
  };
}

/**
 * Probe a bounded batch, newest first for unprobed models and re-probing anything older than
 * `maxAgeMs`. Sequential on purpose: a burst of parallel probes is how an account gets rate-limited
 * on its first day.
 */
export async function probeProviderModels(
  config: ProviderConfig,
  models: ProviderModel[],
  options: { max?: number; maxAgeMs?: number; only?: string[]; fetcher?: Fetcher } = {},
): Promise<ProviderModel[]> {
  const fetcher = safeProviderFetcher(options.fetcher ?? fetch);
  const max = options.max ?? 8;
  const maxAge = options.maxAgeMs ?? 24 * 60 * 60 * 1000;
  const now = Date.now();
  const candidates = models.filter((model) => {
    if (options.only && !options.only.includes(model.id)) return false;
    if (!model.probe) return true;
    if (model.probe.status === 'unavailable') return false;
    return now - Date.parse(model.probe.at) > maxAge;
  });
  const batch = candidates.slice(0, max);
  const byId = new Map(models.map((model) => [model.id, model]));
  for (const model of batch) {
    const probe = await probeModel(config, model.id, fetcher);
    byId.set(model.id, { ...model, probe });
  }
  return models.map((model) => byId.get(model.id) ?? model);
}

// ---------------------------------------------------------------------------
// Connection test
// ---------------------------------------------------------------------------

export interface ConnectionTest {
  ok: boolean;
  models: number;
  latencyMs: number;
  /** The model the test actually used, and its reply, so the owner sees a real completion. */
  modelId: string | null;
  reply: string | null;
  error: string | null;
  account: AccountStatus | null;
}

/**
 * Prove a provider works before it is saved: list its models, then spend one cheap call on the
 * smallest thing a chat can be. A provider that answers /models but not a completion is not usable,
 * and the owner should find that out here rather than mid-conversation.
 */
export async function testProviderConnection(
  config: ProviderConfig,
  fetcher: Fetcher = fetch,
  options: { testModel?: string } = {},
): Promise<ConnectionTest> {
  const started = Date.now();
  let models: ProviderModel[];
  try {
    models = await listProviderModels(config, fetcher);
  } catch (err) {
    return {
      ok: false,
      models: 0,
      latencyMs: Date.now() - started,
      modelId: null,
      reply: null,
      error: err instanceof Error ? err.message : 'Could not list models.',
      account: null,
    };
  }

  const account = config.kind === 'openrouter' ? await fetchAccount(config.key, safeProviderFetcher(fetcher)) : null;
  const candidates =
    config.kind === 'openrouter'
      ? [...new Set([AUTO_FREE_MODEL, ...models.filter((model) => model.free && !NOT_CHAT.test(model.id) && !/toolcall|tool-call/i.test(model.id)).slice(0, 2).map((model) => model.id)])]
      : testCandidates(models, options.testModel);
  if (candidates.length === 0) {
    return {
      ok: false,
      models: models.length,
      latencyMs: Date.now() - started,
      modelId: null,
      reply: null,
      error: 'The provider listed no model to test with.',
      account,
    };
  }

  // A catalogue can list models a chat call cannot use (embeddings, image or audio models), so a
  // failed first candidate is not a failed provider: try the next few before giving up.
  let last: { id: string; ok: boolean; text: string; error: string | null } | null = null;
  for (const candidate of candidates.slice(0, 4)) {
    const result = await chatWithProvider(
      config,
      { model: candidate, messages: [{ role: 'user', content: 'ping' }], maxTokens: 8 },
      fetcher,
    );
    last = { id: candidate, ok: result.ok, text: result.text, error: result.error };
    if (result.ok) break;
    // A bad key or a rate limit will not get better on another model.
    if (result.status === 401 || result.status === 403 || result.status === 429) break;
  }
  return {
    ok: Boolean(last?.ok),
    models: models.length,
    latencyMs: Date.now() - started,
    modelId: last?.id ?? null,
    reply: last?.ok ? last.text.slice(0, 120) : null,
    error: last?.ok ? null : (last?.error ?? 'The provider did not answer.'),
    account,
  };
}

const NOT_CHAT = /embed|aqa|imagen|veo|tts|image|audio|whisper|moderation|rerank|transcrib|live|robotics/i;

/** Chat-looking models first, the owner's preferred one ahead of all, cheap-sounding names next. */
export function testCandidates(models: ProviderModel[], preferred?: string): string[] {
  const ids = models.map((model) => model.id);
  const chat = ids.filter((id) => !NOT_CHAT.test(id));
  const cheap = chat.filter((id) => /flash-lite|[-/]mini|[-/]small|[-/]lite|[-/]8b|instant|[-/]nano/i.test(id));
  const ordered = [preferred && ids.includes(preferred) ? preferred : '', ...cheap, ...chat].filter(Boolean);
  return [...new Set(ordered)];
}

// ---------------------------------------------------------------------------
// Cost
// ---------------------------------------------------------------------------

/**
 * What one call cost, from the prices the provider published. Null when the price is unknown:
 * an unpriced provider is not a free one.
 */
export function estimateCostUsd(
  model: Pick<ProviderModel, 'priceKnown' | 'promptPricePerMTok' | 'completionPricePerMTok'>,
  usage: { promptTokens: number | null; completionTokens: number | null },
): number | null {
  if (!model.priceKnown) return null;
  const prompt = model.promptPricePerMTok;
  const completion = model.completionPricePerMTok;
  if (prompt === null || completion === null) return null;
  const promptTokens = usage.promptTokens ?? 0;
  const completionTokens = usage.completionTokens ?? 0;
  return (promptTokens / 1_000_000) * prompt + (completionTokens / 1_000_000) * completion;
}
