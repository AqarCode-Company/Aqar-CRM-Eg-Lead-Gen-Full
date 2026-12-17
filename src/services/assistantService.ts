/**
 * The assistant's client.
 *
 * The browser never holds the provider key: it sends the key once, gets a masked hint back, and
 * from then on only ever reads the hint. Every call goes through the CRM's own API, which is where
 * the key is unsealed and the model is called.
 */
import { auth } from '../firebase/config';
import { callApi } from './pgClient';

export interface AssistantModel {
  id: string;
  name: string;
  free: boolean;
  freeSuffix: boolean;
  contextLength: number;
  maxOutputTokens: number | null;
  promptPricePerMTok: number;
  completionPricePerMTok: number;
  hasNonTokenPrice: boolean;
  inputModalities: string[];
  outputModalities: string[];
  description: string;
}

export interface AssistantCatalogue {
  fetchedAt: string;
  fromCache: boolean;
  totalCount: number;
  grouped: { free: AssistantModel[]; paid: AssistantModel[] };
  counts: { free: number; paid: number; all: number };
}

export interface AccountStatus {
  isFreeTier: boolean;
  usage: number | null;
  limitRemaining: number | null;
  freeModelDaily: { used: number | null; limit: number | null };
}

/** The router alias that picks an available free model; the picker's default. */
export const AUTO_FREE_MODEL = 'openrouter/free';

export interface AssistantSettings {
  provider: string;
  hasKey: boolean;
  keyHint: string | null;
  keySavedAt: string | null;
  modelId: string | null;
  enabled: boolean;
  encryptionConfigured: boolean;
  freeTier: { perDayNew: number; perMinute: number; perDayWithCredits: number };
  account: AccountStatus | null;
  permissions: { proposeOnly: true; tools: string[] };
}

export interface RateLimit {
  limit: number | null;
  remaining: number | null;
  resetAt: string | null;
}

export interface AssistantProposal {
  id: string;
  tool: string;
  summary: string;
  payload: Record<string, unknown>;
  status: 'proposed' | 'approved' | 'rejected' | 'applied' | 'failed';
  conversationId?: string | null;
  createdAt?: string;
  error?: string;
}

export interface ChatReply {
  conversationId: string;
  messageId: string;
  text: string;
  usage: { promptTokens: number | null; completionTokens: number | null };
  rateLimit: RateLimit;
  account: AccountStatus | null;
  fromReasoning: boolean;
  finishReason: string | null;
  fellBackFrom: string | null;
  proposals: AssistantProposal[];
}

export class AssistantError extends Error {
  readonly status: number;
  readonly rateLimit: RateLimit | null;
  constructor(message: string, status: number, rateLimit: RateLimit | null) {
    super(message);
    this.status = status;
    this.rateLimit = rateLimit;
  }
}

export function fetchAssistantModels(force = false): Promise<AssistantCatalogue> {
  return callApi<AssistantCatalogue>('assistant-models', { force });
}

export function fetchAssistantSettings(): Promise<AssistantSettings> {
  return callApi<AssistantSettings>('assistant-settings', {});
}

export function saveAssistantKey(key: string): Promise<{ hasKey: boolean; keyHint: string }> {
  return callApi('assistant-key-save', { key });
}

export function clearAssistantKey(): Promise<{ hasKey: boolean }> {
  return callApi('assistant-key-clear', {});
}

export function updateAssistantSettings(patch: {
  modelId?: string | null;
  enabled?: boolean;
}): Promise<AssistantSettings> {
  return callApi<AssistantSettings>('assistant-settings-update', patch);
}

/**
 * Send a message. A rate limit is a normal answer here, not a thrown error: the widget has to show
 * how many requests are left and when they reset, so the body is read on a non-2xx response too.
 */
export async function sendAssistantMessage(input: {
  conversationId: string | null;
  modelId: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<ChatReply> {
  const user = auth.currentUser;
  if (!user) throw new AssistantError('Not signed in', 401, null);
  const token = await user.getIdToken();
  const response = await fetch('/api/db/assistant-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!response.ok) {
    const body = (parsed ?? {}) as { error?: unknown; rateLimit?: RateLimit };
    throw new AssistantError(
      typeof body.error === 'string' ? body.error : `Assistant error (HTTP ${response.status})`,
      response.status,
      body.rateLimit ?? null,
    );
  }
  return parsed as ChatReply;
}

export async function listAssistantProposals(status = ''): Promise<{ proposals: AssistantProposal[] }> {
  return callApi('assistant-proposals', { status });
}

export function decideAssistantProposal(
  id: string,
  decision: 'approved' | 'rejected',
): Promise<{ id: string; status: string }> {
  return callApi('assistant-proposal-decide', { id, decision });
}

export function markAssistantProposalApplied(
  id: string,
  result: Record<string, unknown>,
): Promise<{ id: string; status: string }> {
  return callApi('assistant-proposal-applied', { id, result });
}

export interface ApiToken {
  id: string;
  label: string;
  prefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export const API_TOKEN_SCOPES = [
  'companies:read',
  'companies:write',
  'contacts:read',
  'opportunities:read',
  'competitors:read',
  'assistant:chat',
] as const;

export function listApiTokens(): Promise<{ tokens: ApiToken[] }> {
  return callApi('api-tokens', {});
}

export function mintApiToken(
  label: string,
  scopes: string[],
): Promise<{ id: string; label: string; token: string; scopes: string[] }> {
  return callApi('api-token-mint', { label, scopes });
}

export function revokeApiToken(id: string): Promise<{ id: string; revokedAt: string }> {
  return callApi('api-token-revoke', { id });
}
