/**
 * The OpenRouter adapter.
 *
 * Two facts shape this file:
 *
 *   1. The model catalogue is not written down anywhere in this repository. It is fetched live from
 *      GET https://openrouter.ai/api/v1/models, because a hardcoded list is wrong within weeks and
 *      the owner would end up picking a model that no longer exists. The response is paginated
 *      (`data`, `total_count`, `links.next`) and is cached for a few hours with an explicit refresh.
 *
 *   2. Free and paid are read from the price, not from the model's name. A model is free only when
 *      every price it publishes is zero. The `:free` suffix is a hint, not the fact: the catalogue
 *      contains models with a zero prompt and completion price that still charge per request or per
 *      image, and those are paid.
 *
 * The provider key never appears in this module's output. It is passed in, used for one request,
 * and never echoed back.
 */

import { isIP } from 'node:net';

const CATALOGUE_URL = 'https://openrouter.ai/api/v1/models';
const KEY_URL = 'https://openrouter.ai/api/v1/key';

/**
 * The router alias that auto-selects an available free model. It is not in the catalogue (it is a
 * routing target, not a model), so the picker adds it explicitly and it is the default: a free-first
 * setup should not fail because one free model is congested upstream.
 */
export const AUTO_FREE_MODEL = 'openrouter/free';
const CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_PAGES = 20;

export interface OpenRouterPricing {
  [key: string]: unknown;
}

export interface OpenRouterRawModel {
  id?: unknown;
  name?: unknown;
  created?: unknown;
  description?: unknown;
  context_length?: unknown;
  architecture?: {
    input_modalities?: unknown;
    output_modalities?: unknown;
    modality?: unknown;
  } | null;
  pricing?: OpenRouterPricing | null;
  top_provider?: { context_length?: unknown; max_completion_tokens?: unknown } | null;
}

/** A model as the app sees it. Prices are USD per million tokens, rounded for display later. */
export interface AssistantModel {
  id: string;
  name: string;
  free: boolean;
  /** True when the id carries the `:free` suffix, kept so the UI can explain a mismatch. */
  freeSuffix: boolean;
  contextLength: number;
  maxOutputTokens: number | null;
  promptPricePerMTok: number;
  completionPricePerMTok: number;
  /** Any price that is not per-token (per request, per image, per second) and is above zero. */
  hasNonTokenPrice: boolean;
  inputModalities: string[];
  outputModalities: string[];
  description: string;
}

export interface Catalogue {
  models: AssistantModel[];
  totalCount: number;
  fetchedAt: number;
  fromCache: boolean;
}

type Fetcher = typeof fetch;

let cache: { at: number; models: AssistantModel[]; totalCount: number } | null = null;

/** Test seam: forget the cached catalogue. */
export function clearCatalogueCache() {
  cache = null;
}

function numericPrice(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/**
 * Every published price is zero. `overrides` and other non-numeric entries are skipped: they are
 * not a price for this model, they are a per-provider price table.
 */
export function isFreePricing(pricing: OpenRouterPricing | null | undefined): boolean {
  if (!pricing) return false;
  for (const value of Object.values(pricing)) {
    if (typeof value === 'object' && value !== null) continue;
    if (numericPrice(value) !== 0) return false;
  }
  return true;
}

/** True when a price field that is not prompt/completion is above zero. */
export function hasNonTokenPrice(pricing: OpenRouterPricing | null | undefined): boolean {
  if (!pricing) return false;
  for (const [key, value] of Object.entries(pricing)) {
    if (key === 'prompt' || key === 'completion') continue;
    if (typeof value === 'object' && value !== null) continue;
    if (numericPrice(value) !== 0) return true;
  }
  return false;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

export function normalizeModel(raw: OpenRouterRawModel): AssistantModel | null {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id;
  const pricing = raw.pricing ?? {};
  const contextLength =
    typeof raw.context_length === 'number' && Number.isFinite(raw.context_length)
      ? raw.context_length
      : 0;
  const maxOutput =
    raw.top_provider && typeof raw.top_provider.max_completion_tokens === 'number'
      ? raw.top_provider.max_completion_tokens
      : null;
  const description = typeof raw.description === 'string' ? raw.description : '';
  return {
    id,
    name,
    free: isFreePricing(pricing),
    freeSuffix: id.endsWith(':free'),
    contextLength,
    maxOutputTokens: maxOutput,
    promptPricePerMTok: numericPrice(pricing.prompt) * 1_000_000,
    completionPricePerMTok: numericPrice(pricing.completion) * 1_000_000,
    hasNonTokenPrice: hasNonTokenPrice(pricing),
    inputModalities: stringList(raw.architecture?.input_modalities),
    outputModalities: stringList(raw.architecture?.output_modalities),
    description: description.length > 400 ? `${description.slice(0, 397)}...` : description,
  };
}

function nextPageUrl(payload: unknown): string | null {
  const links = (payload as { links?: { next?: unknown } } | null)?.links;
  const next = links?.next;
  if (typeof next !== 'string' || !next) return null;
  try {
    const parsed = new URL(next, CATALOGUE_URL);
    // The catalogue is the only host this adapter will follow.
    if (parsed.hostname !== 'openrouter.ai') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Fetch the catalogue, following pagination. A failure on a later page keeps the models already
 * read rather than losing the whole catalogue.
 */
export async function fetchCatalogueModels(
  fetcher: Fetcher = fetch,
): Promise<{ models: AssistantModel[]; totalCount: number }> {
  const models: AssistantModel[] = [];
  let url: string | null = CATALOGUE_URL;
  let totalCount = 0;
  let pages = 0;
  while (url && pages < MAX_PAGES) {
    pages += 1;
    const response = await fetcher(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      if (pages === 1) throw new Error(`OpenRouter catalogue returned HTTP ${response.status}`);
      break;
    }
    const payload = (await response.json()) as {
      data?: OpenRouterRawModel[];
      total_count?: unknown;
      links?: { next?: unknown };
    };
    if (typeof payload.total_count === 'number') totalCount = payload.total_count;
    for (const raw of payload.data ?? []) {
      const model = normalizeModel(raw);
      if (model) models.push(model);
    }
    url = nextPageUrl(payload);
  }
  if (models.length === 0) throw new Error('OpenRouter returned an empty model catalogue');
  return { models, totalCount: totalCount || models.length };
}

export async function getCatalogue(
  options: { force?: boolean; ttlMs?: number; fetcher?: Fetcher; now?: number } = {},
): Promise<Catalogue> {
  const now = options.now ?? Date.now();
  const ttl = options.ttlMs ?? DEFAULT_TTL_MS;
  if (!options.force && cache && now - cache.at < ttl) {
    return { ...cache, fetchedAt: cache.at, fromCache: true };
  }
  const fresh = await fetchCatalogueModels(options.fetcher);
  cache = { at: now, models: fresh.models, totalCount: fresh.totalCount };
  return { ...fresh, fetchedAt: now, fromCache: false };
}

/**
 * Models a chat widget can actually use: text in, text out. A model that also emits audio, images
 * or video (a music or image generator) is not a conversation model, even when text is among its
 * outputs, so it is left out of the picker rather than offered and failing on first use.
 */
export function chatModels(models: AssistantModel[]): AssistantModel[] {
  return models.filter((model) => {
    const outputs = model.outputModalities;
    const inputs = model.inputModalities;
    const textOut = outputs.length === 0 || (outputs.includes('text') && outputs.length === 1);
    const textIn = inputs.length === 0 || inputs.includes('text');
    return textOut && textIn;
  });
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatUsage {
  promptTokens: number | null;
  completionTokens: number | null;
}

export interface RateLimit {
  limit: number | null;
  remaining: number | null;
  resetAt: string | null;
}

export interface ProposedToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export interface ChatResult {
  ok: boolean;
  status: number;
  text: string;
  /** True when the text came from the model's reasoning field because content was null. */
  fromReasoning: boolean;
  finishReason: string | null;
  usage: ChatUsage;
  rateLimit: RateLimit;
  error: string | null;
  /** Tool calls the model asked for. The adapter never runs one; the caller decides. */
  toolCalls: ProposedToolCall[];
}

function headerNumber(headers: Headers, names: string[]): number | null {
  for (const name of names) {
    const value = headers.get(name);
    if (value === null) continue;
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

/**
 * Read the account's free-model quota from the response headers OpenRouter reports it in. Absent
 * headers stay null: a missing count is not the same fact as zero requests left.
 */
export function readRateLimit(headers: Headers): RateLimit {
  const resetRaw =
    headers.get('x-ratelimit-reset') ??
    headers.get('x-ratelimit-reset-requests') ??
    headers.get('retry-after');
  let resetAt: string | null = null;
  if (resetRaw) {
    const asNumber = Number.parseInt(resetRaw, 10);
    if (Number.isFinite(asNumber) && String(asNumber) === resetRaw.trim()) {
      // Seconds until reset.
      resetAt = new Date(Date.now() + asNumber * 1000).toISOString();
    } else {
      const parsed = Date.parse(resetRaw);
      if (Number.isFinite(parsed)) resetAt = new Date(parsed).toISOString();
    }
  }
  return {
    limit: headerNumber(headers, ['x-ratelimit-limit', 'x-ratelimit-limit-requests']),
    remaining: headerNumber(headers, ['x-ratelimit-remaining', 'x-ratelimit-remaining-requests']),
    resetAt,
  };
}

/**
 * A provider base URL is operator configuration, but it still may not point into the app's own
 * network: only https (or loopback, for a local model in development), no credentials, and a public
 * hostname. Without this, a workspace's provider row would be a way to reach internal addresses.
 */
function resolveChatBase(raw: string | undefined): { ok: true; url: string } | { ok: false; error: string } {
  const candidate = (raw ?? '').trim() || CHAT_URL.replace('/chat/completions', '');
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'The provider base URL is not a valid address.' };
  }
  const loopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) {
    return { ok: false, error: 'The provider base URL must be an https address.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'The provider base URL must not carry credentials.' };
  }
  if (!loopback && privateHost(parsed.hostname)) {
    return { ok: false, error: 'The provider base URL must be a public address.' };
  }
  return { ok: true, url: parsed.toString().replace(/\/+$/, '') };
}

function privateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  const version = isIP(host);
  if (version === 4) {
    const [a, b] = host.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  // An IPv6 literal is never a model provider; loopback was already allowed above.
  return version === 6;
}

export interface ChatRequest {
  key: string;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  /** Tool schemas the model may propose with; the adapter never executes one. */
  tools?: unknown[];
  fetcher?: Fetcher;
  appTitle?: string;
  appUrl?: string;
  /** Any OpenAI-compatible base URL; defaults to OpenRouter's. */
  baseUrl?: string;
}

export async function chatCompletion(request: ChatRequest): Promise<ChatResult> {
  const fetcher = request.fetcher ?? fetch;
  const body: Record<string, unknown> = {
    model: request.model,
    messages: request.messages,
    stream: false,
  };
  if (typeof request.temperature === 'number') body.temperature = request.temperature;
  if (typeof request.maxTokens === 'number') body.max_tokens = request.maxTokens;
  if (request.tools && request.tools.length > 0) body.tools = request.tools;

  const base = resolveChatBase(request.baseUrl);
  if (!base.ok) {
    return {
      ok: false,
      status: 400,
      text: '',
      usage: { promptTokens: null, completionTokens: null },
      rateLimit: { limit: null, remaining: null, resetAt: null },
      error: base.error,
      toolCalls: [],
      fromReasoning: false,
      finishReason: null,
    };
  }

  let response: Response;
  try {
    const chatUrl = `${base.url}/chat/completions`;
    response = await fetcher(chatUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${request.key}`,
        'Content-Type': 'application/json',
        ...(request.appTitle ? { 'X-Title': request.appTitle } : {}),
        ...(request.appUrl ? { 'HTTP-Referer': request.appUrl } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    return {
      ok: false,
      status: 502,
      text: '',
      usage: { promptTokens: null, completionTokens: null },
      rateLimit: { limit: null, remaining: null, resetAt: null },
      error: 'Could not reach the model provider.',
      toolCalls: [],
      fromReasoning: false,
      finishReason: null,
    };
  }

  const rateLimit = readRateLimit(response.headers);
  if (!response.ok) {
    let detail = '';
    try {
      const payload = (await response.json()) as { error?: { message?: unknown } | string };
      if (typeof payload.error === 'string') detail = payload.error;
      else if (payload.error && typeof payload.error.message === 'string') {
        detail = payload.error.message;
      }
    } catch {
      /* a provider error without a JSON body is still an error */
    }
    return {
      ok: false,
      status: response.status,
      text: '',
      usage: { promptTokens: null, completionTokens: null },
      rateLimit,
      error: detail || `Provider returned HTTP ${response.status}`,
      toolCalls: [],
      fromReasoning: false,
      finishReason: null,
    };
  }

  const payload = (await response.json()) as {
    choices?: Array<{
      message?: { content?: unknown; reasoning?: unknown; tool_calls?: unknown };
      finish_reason?: unknown;
    }>;
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
  };
  const message = payload.choices?.[0]?.message;
  const finishReason =
    typeof payload.choices?.[0]?.finish_reason === 'string'
      ? (payload.choices[0].finish_reason as string)
      : null;
  let content = typeof message?.content === 'string' ? message.content : '';
  // Some free models return content null and put the text in `reasoning`. Showing an empty bubble
  // would read as a broken assistant, so the reasoning text is used and the caller is told.
  let fromReasoning = false;
  if (!content.trim() && typeof message?.reasoning === 'string' && message.reasoning.trim()) {
    content = message.reasoning;
    fromReasoning = true;
  }
  const usage = payload.usage ?? {};
  const toolCalls: ProposedToolCall[] = [];
  if (Array.isArray(message?.tool_calls)) {
    for (const call of message.tool_calls as Array<{ function?: { name?: unknown; arguments?: unknown } }>) {
      const name = typeof call?.function?.name === 'string' ? call.function.name : '';
      if (!name) continue;
      let parsed: Record<string, unknown> = {};
      const rawArgs = call.function?.arguments;
      if (typeof rawArgs === 'string') {
        try {
          const value = JSON.parse(rawArgs) as unknown;
          if (value && typeof value === 'object') parsed = value as Record<string, unknown>;
        } catch {
          parsed = {};
        }
      } else if (rawArgs && typeof rawArgs === 'object') {
        parsed = rawArgs as Record<string, unknown>;
      }
      toolCalls.push({ name, arguments: parsed });
    }
  }
  return {
    ok: true,
    status: 200,
    text: content,
    fromReasoning,
    finishReason,
    usage: {
      promptTokens: typeof usage.prompt_tokens === 'number' ? usage.prompt_tokens : null,
      completionTokens: typeof usage.completion_tokens === 'number' ? usage.completion_tokens : null,
    },
    rateLimit,
    error: null,
    toolCalls,
  };
}

export interface AccountStatus {
  isFreeTier: boolean;
  usage: number | null;
  limitRemaining: number | null;
  freeModelDaily: { used: number | null; limit: number | null };
}

/**
 * The account behind the key: whether it is on the free tier and how much of the free-model daily
 * allowance is used. Read live, so the widget shows the account's own count rather than a guess.
 */
export async function fetchAccount(
  key: string,
  fetcher: Fetcher = fetch,
): Promise<AccountStatus | null> {
  let response: Response;
  try {
    response = await fetcher(KEY_URL, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  const payload = (await response.json()) as {
    data?: {
      is_free_tier?: unknown;
      usage?: unknown;
      limit_remaining?: unknown;
      free_model_daily_requests?: { used?: unknown; limit?: unknown };
    };
  };
  const data = payload.data ?? {};
  const number = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) ? value : null;
  return {
    isFreeTier: data.is_free_tier === true,
    usage: number(data.usage),
    limitRemaining: number(data.limit_remaining),
    freeModelDaily: {
      used: number(data.free_model_daily_requests?.used),
      limit: number(data.free_model_daily_requests?.limit),
    },
  };
}

/** The only form of a key that may ever be returned to a browser or written to a log. */
export function maskKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 10) return '****';
  return `${trimmed.slice(0, 8)}…${trimmed.slice(-4)}`;
}

/** OpenRouter keys are `sk-or-v1-...`; the check is a shape check, not proof the key works. */
export function looksLikeOpenRouterKey(key: string): boolean {
  return /^sk-or-v1-[A-Za-z0-9]{20,}$/.test(key.trim());
}
