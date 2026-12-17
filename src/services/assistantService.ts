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
  providerId: string;
  providerLabel: string;
  free: boolean;
  priceKnown: boolean;
  freeSuffix: boolean;
  contextLength: number;
  maxOutputTokens: number | null;
  promptPricePerMTok: number | null;
  completionPricePerMTok: number | null;
  hasNonTokenPrice: boolean;
  inputModalities: string[];
  outputModalities: string[];
  description: string;
  /** A catalogue entry is not proof the model works; only a successful probe makes it selectable. */
  probe?: {
    status: 'ok' | 'unavailable' | 'transient' | 'unprobed';
    at: string;
    latencyMs: number | null;
    error: string | null;
  };
}

export interface AssistantProviderSummary {
  id: string;
  kind: 'openrouter' | 'openai_compatible';
  label: string;
  baseUrl: string;
  hasKey: boolean;
  keyHint: string | null;
  keySavedAt: string | null;
  modelsCount: number;
  /** How many of this provider's models answered a probe and can be selected. */
  selectable?: number;
  modelsFetchedAt: string | null;
  allowFallback: boolean;
  enabled: boolean;
  createdAt: string;
  lastTest?: { at: string; ok: boolean; error: string | null; modelId: string | null; latencyMs: number | null } | null;
}

export interface AssistantCatalogue {
  groups: Array<{ providerId: string; providerLabel: string; models: AssistantModel[] }>;
  fetchedAt: string | null;
  counts: { total: number; free: number; paid: number; unpriced: number };
  providers: AssistantProviderSummary[];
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
  providerId: string | null;
  providers: AssistantProviderSummary[];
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
  target?: {
    mode: 'new' | 'update';
    entity: 'company' | 'contact' | 'opportunity' | 'email';
    id: string | null;
    name: string | null;
    href: string | null;
    before: Record<string, string | null>;
  };
}

export interface ChatReply {
  conversationId: string;
  messageId: string;
  text: string;
  usage: { promptTokens: number | null; completionTokens: number | null };
  rateLimit: RateLimit;
  account: AccountStatus | null;
  answeredBy: { providerId: string; providerLabel: string; modelId: string; modelName: string } | null;
  fellBackFrom: string | null;
  estimatedCostUsd: number | null;
  fromReasoning: boolean;
  finishReason: string | null;
  proposals: AssistantProposal[];
  job?: string | null;
  skillsUsed?: Array<{ slug: string; title: string; version: number }>;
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

export interface ConnectionTest {
  ok: boolean;
  models: number;
  latencyMs: number;
  modelId: string | null;
  reply: string | null;
  error: string | null;
}

export function testAssistantProvider(input: {
  kind: 'openrouter' | 'openai_compatible';
  label: string;
  baseUrl?: string;
  key: string;
}): Promise<ConnectionTest> {
  return callApi<ConnectionTest>('assistant-provider-test', input);
}

export function saveAssistantProvider(input: {
  id?: string;
  kind: 'openrouter' | 'openai_compatible';
  label: string;
  baseUrl?: string;
  key?: string;
  allowFallback?: boolean;
}): Promise<ConnectionTest & { providerId: string; keyHint: string; modelsCount: number }> {
  return callApi('assistant-provider-save', input);
}

export function setAssistantProviderOptions(input: {
  id: string;
  allowFallback?: boolean;
  enabled?: boolean;
}): Promise<{ id: string }> {
  return callApi('assistant-provider-options', input);
}

export function deleteAssistantProvider(id: string): Promise<{ id: string; deleted: boolean }> {
  return callApi('assistant-provider-delete', { id });
}

export function refreshAssistantProviderModels(id: string): Promise<{
  id: string;
  modelsCount: number;
  selectable: number;
  unprobed: number;
}> {
  return callApi('assistant-provider-models', { id });
}

export function probeAssistantProvider(
  id: string,
  modelId?: string,
): Promise<{ id: string; modelsCount: number; selectable: number; unprobed: number; unavailable: number }> {
  return callApi('assistant-provider-probe', { id, modelId });
}

export function updateAssistantSettings(patch: {
  providerId?: string | null;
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
  providerId: string | null;
  modelId: string;
  job?: string | null;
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
  'contacts:read',
  'opportunities:read',
  'competitors:read',
  'proposals:read',
  'proposals:create',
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

// ---------------------------------------------------------------------------
// Skills and evaluation
// ---------------------------------------------------------------------------

export type SkillOrigin = 'authored' | 'imported' | 'adapted';

export interface SkillJob {
  id: string;
  labelAr: string;
  labelEn: string;
}

export interface AssistantSkill {
  id: string;
  slug: string;
  title: string;
  job: string;
  triggers: string[];
  enabled: boolean;
  version: number;
  origin: SkillOrigin;
  sourceUrl: string | null;
  sourceFetchedAt: string | null;
  tokens: number;
  updatedAt: string;
  lastRun: { id: string; version: number; at: string } | null;
}

export interface SkillDetail {
  skill: AssistantSkill & { body: string };
  versions: Array<{ version: number; title: string; hash: string; changeNote: string; createdAt: string }>;
}

export interface ArmSummary {
  scored: number;
  errors: number;
  mean: number | null;
  passRate: number | null;
}

export interface EvalRun {
  id: string;
  version: number;
  job: string;
  modelId: string;
  at: string;
  totalCostUsd: number;
  summary: {
    cases: number;
    withSkill: ArmSummary;
    baseline: ArmSummary;
    delta: number | null;
    verdict: 'helps' | 'hurts' | 'no_difference' | 'not_enough_data';
  };
  problems: Array<{
    caseId: string;
    caseLabel: string;
    arm: 'with_skill' | 'baseline';
    error: string | null;
    failedChecks: string[];
  }>;
}

export function listAssistantSkills(): Promise<{ jobs: SkillJob[]; skills: AssistantSkill[] }> {
  return callApi('assistant-skills', {});
}

export function getAssistantSkill(id: string): Promise<SkillDetail> {
  return callApi('assistant-skill-get', { id });
}

export function saveAssistantSkill(input: {
  id?: string;
  slug?: string;
  title: string;
  job: string;
  triggers: string[];
  body: string;
  changeNote?: string;
}): Promise<{ id: string; version: number }> {
  return callApi('assistant-skill-save', input);
}

export function setAssistantSkillEnabled(id: string, enabled: boolean): Promise<{ id: string; enabled: boolean }> {
  return callApi('assistant-skill-enable', { id, enabled });
}

export function deleteAssistantSkill(id: string): Promise<{ id: string }> {
  return callApi('assistant-skill-delete', { id });
}

export function importAssistantSkill(url: string): Promise<{ id: string; slug: string; sourceUrl: string }> {
  return callApi('assistant-skill-import', { url });
}

export function startSkillEval(input: {
  skillId: string;
  providerId: string;
  modelId: string;
  job?: string;
}): Promise<{
  runId: string;
  job: string;
  skillVersion: number;
  callsPlanned: number;
  steps: Array<{ caseId: string; arm: 'baseline' | 'with_skill' }>;
}> {
  return callApi('assistant-eval-start', input);
}

export function stepSkillEval(input: {
  runId: string;
  caseId: string;
  arm: 'baseline' | 'with_skill';
}): Promise<{ caseId: string; arm: string; score: number; passed: boolean; error: string | null }> {
  return callApi('assistant-eval-step', input);
}

export function fetchSkillEvalHistory(skillId: string): Promise<{ runs: EvalRun[] }> {
  return callApi('assistant-eval-history', { skillId });
}

export function retestAssistantProvider(id: string): Promise<{ ok: boolean; error: string | null; modelId: string | null; latencyMs: number; at: string }> {
  return callApi('assistant-provider-retest', { id });
}
