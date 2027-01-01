import { handleChatbotAction } from './chatbotAdmin.js';
import { pgConnectionOptions } from './pgSsl.js';
/**
 * The CRM's PostgreSQL data API.
 *
 * The browser cannot hold a database connection, so every read and write goes
 * through this module. It is mounted twice: by the Express server (server.ts,
 * used by `npm run dev` and any node host) and by the Vercel function
 * (api/db/[...action].ts), so there is one implementation.
 *
 * Workspace requests are authenticated by a verified Firebase ID token or an explicitly scoped API token.
 * Generic collection operations and each specialized handler enforce workspace ownership in their own
 * SQL predicates; the shared identity check is not a substitute for per-action/related-record authorization.
 *
 * The client speaks the same shape the app used against Firestore (collection,
 * document id, where/orderBy/limit/startAfter), which keeps the service layer
 * unchanged. Field names are camelCase in JSON and snake_case in SQL; ids stay
 * text so links, reference-data ids and governorate grouping survive the move.
 */
import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, type PoolClient } from 'pg';
import { identityToolkitLookupUrl } from './authEmulator.js';
import { firebaseTokenCacheExpiry } from './firebaseTokenCache.js';
import { publicWebsitePricing, websitePricingAdmin } from './websitePricing.js';
import { listWebsiteAddons, websiteAddonsAdmin } from './websiteAddons.js';
import {
  decideProposal,
  deleteAssistantProvider,
  getAssistantModels,
  getAssistantSettings,
  listApiTokens,
  listProposals,
  mintApiToken,
  enrichCompanyFromWebsite,
  probeAssistantProvider,
  retestAssistantProvider,
  proposeViaToken,
  refreshProviderModels,
  revokeApiToken,
  runAssistantChat,
  saveAssistantProvider,
  setProviderOptions,
  testAssistantProvider,
  updateAssistantSettings,
} from './assistant.js';
import { increment } from './metrics.js';
import { deleteSkill, getSkill, importSkill, listSkills, saveSkill, setSkillEnabled } from './assistantSkills.js';
import { evalHistory, evalStart, evalStep } from './assistantEval.js';
import { authorizeToken, isTokenHeader } from './tokenAuth.js';
import { applyProposal } from './proposalApply.js';
import { handlePublicProposalAction, PUBLIC_PROPOSAL_ACTIONS } from './commercialProposalLinks.js';
import { readAutomationMonitor } from './automationMonitor.js';
import { ingestComms, logComms, pullCommsQueue, readCommsMonitor, readCommsTimeline, recordCommsResults } from './comms.js';
import { createExtractionJob, getJob, listJobs, runJobStep, stopJob } from './jobs.js';
import {
  channelFeedAdd,
  channelFeedRemove,
  channelFeedRotate,
  channelFeedSync,
  channelFeedsOverview,
} from './channelFeeds.js';
import {
  workMatchingOverview,
  workPostAdd,
  workPostRemove,
  workPostStatus,
  workProfileSave,
} from './workMatching.js';
import { prospectSetStage, prospectsCoverage, prospectsList, prospectsOverview } from './prospects.js';
import { companyCard } from './companyCard.js';
import { companyBusinessProfileGet, companyBusinessProfileSave, companyBusinessCoverage } from './companyBusinessProfile.js';
import { recordCard } from './recordCard.js';
import { followupRestart, followupsList } from './followups.js';
import { competitorScopeClauses, marketClause, scopeClauses } from './scope.js';
import { ideaConvert, ideaEvaluate, ideaGet, ideaSave, ideaTransition, ideasPage } from './ideas.js';
import { auditHistoryPage } from './auditHistory.js';
import { attachmentUpload, attachmentsPage } from './attachments.js';
import {
  solutionBriefGet,
  solutionBriefSave,
  solutionBriefsPage,
  solutionRequirementDelete,
  solutionRequirementSave,
  solutionRequirementUpdate,
  solutionRiskDelete,
  solutionRiskSave,
  solutionRiskUpdate,
} from './solutions.js';
import {
  deliveryDeliverableSave,
  deliveryChecklistPage,
  deliveryChecklistSave,
  deliveryOnboardingStart,
  deliveryProjectLink,
  deliveryMilestoneSave,
  deliveryProjectGet,
  deliveryProjectSave,
  deliveryProjectsPage,
} from './delivery.js';import { handleCommercialProposalAction } from './commercialProposals.js';
import { deliveryExpansionLink } from './deliveryExpansion.js';
import { competitorMarkets, competitorMarketsSet } from './competitorMarkets.js';
import { marketPerformanceReport } from './marketPerformance.js';
import { companyPainSet, companyPainsGet, marketSystemsMap, painIdea, hospitalitySystemsAdd } from './marketSystems.js';
import { websiteCheckAction } from './websiteCheck.js';
import { marketPricingMap, pricePackageSave, pricePromotionSave } from './marketPricing.js';
import {
  researchBrief,
  researchFindingDelete,
  researchFindingSave,
  researchItemDelete,
  researchItemSave,
  researchProjectGet,
  researchProjectSave,
  researchProjectTransition,
  researchProjectsPage,
  researchValidationSave,
} from './research.js';
import {
  evidenceLibraryPage,
  evidenceLinkDelete,
  evidenceLinkSave,
  evidenceSourceSave,
} from './evidence.js';
import { pageChangeReview, pageChanges } from './pageRereads.js';
import { webSearchDecide, webSearchResults, webSearchRun } from './webSearch.js';
import { solutionBriefLinkProposal, solutionBriefProvenance } from './solutionProvenance.js';
import { researchBriefLinks } from './researchBriefLinks.js';
// Solution Studio features and the delivery blueprint (migration 0047). One import line, added by
// the feature/blueprint lane; the dispatch for it is the single appended block at the end of the switch.
import {
  solutionBlueprintGet,
  solutionBlueprintSave,
  solutionBlueprintStepDelete,
  solutionBlueprintStepSave,
  solutionFeatureDelete,
  solutionFeatureSave,
  solutionFeaturesPage,
} from './solutionBlueprint.js';
import { listTemplates, syncTemplates } from './messageTemplates.js';
import { handleWorkflowAction } from './workflows.js';
import {
  approveCampaign,
  campaignSignals,
  deleteIcpProfile,
  getCampaign,
  listCampaigns,
  listIcpProfiles,
  offerSources,
  saveCampaign,
  saveIcpProfile,
} from './campaigns.js';
import {
  approvePosts,
  createCalendar,
  generateStep,
  getCalendar,
  listCalendars,
  rejectPost,
  schedulePost,
  updatePost,
} from './social.js';
import { publishPost, tick } from './socialPublish.js';
import {
  draftReply,
  ignoreReply,
  listReplies,
  marketLibrary,
  monthlyReport,
  saveReplyDraft,
  sendReply,
  syncAds,
  syncMetrics,
  syncReplies,
} from './socialInbox.js';
import {
  completeOAuth as completeSocialOAuth,
  connectSocialAccount,
  disconnectSocialAccount,
  listSocialAccounts,
  oauthStart,
  saveSocialAccount,
} from './socialAccounts.js';
import { expectedAreaParent, setAssignmentSql } from './writeSql.js';

export interface DbApiResult {
  status: number;
  body: unknown;
}

/** Marker the client sends instead of a value; the server writes the clock. */
export const SERVER_TIMESTAMP = '__SERVER_TIMESTAMP__';

const COLLECTIONS: Record<string, { table: string; scope: 'workspace_id' | 'id' }> = {
  workspaces: { table: 'workspaces', scope: 'id' },
  users: { table: 'users', scope: 'id' },
  sectors: { table: 'sectors', scope: 'workspace_id' },
  countries: { table: 'countries', scope: 'workspace_id' },
  regions: { table: 'regions', scope: 'workspace_id' },
  pipelineStages: { table: 'pipeline_stages', scope: 'workspace_id' },
  sources: { table: 'sources', scope: 'workspace_id' },
  tags: { table: 'tags', scope: 'workspace_id' },
  companies: { table: 'companies', scope: 'workspace_id' },
  contacts: { table: 'contacts', scope: 'workspace_id' },
  opportunities: { table: 'opportunities', scope: 'workspace_id' },
  activities: { table: 'activities', scope: 'workspace_id' },
  attachments: { table: 'attachments', scope: 'workspace_id' },
  importBatches: { table: 'import_batches', scope: 'workspace_id' },
  importRows: { table: 'import_rows', scope: 'workspace_id' },
  mappingTemplates: { table: 'mapping_templates', scope: 'workspace_id' },
  savedViews: { table: 'saved_views', scope: 'workspace_id' },
  apiTokens: { table: 'api_tokens', scope: 'workspace_id' },
  auditLogs: { table: 'audit_logs', scope: 'workspace_id' },
  // Competitor intelligence (db/migrations/0001). Competitors are market competitors, not CRM
  // companies; they reach crm.companies only through competitorCompanyLinks.
  competitors: { table: 'competitors', scope: 'workspace_id' },
  competitorServices: { table: 'competitor_services', scope: 'workspace_id' },
  competitorMarketPresence: { table: 'competitor_market_presence', scope: 'workspace_id' },
  competitorDigitalPresence: { table: 'competitor_digital_presence', scope: 'workspace_id' },
  competitorTechClaims: { table: 'competitor_tech_claims', scope: 'workspace_id' },
  competitorPricingObservations: { table: 'competitor_pricing_observations', scope: 'workspace_id' },
  competitorReviews: { table: 'competitor_reviews', scope: 'workspace_id' },
  evidenceSources: { table: 'evidence_sources', scope: 'workspace_id' },
  competitorEvidenceLinks: { table: 'competitor_evidence_links', scope: 'workspace_id' },
  competitorCompanyLinks: { table: 'competitor_company_links', scope: 'workspace_id' },
  marketNeeds: { table: 'market_needs', scope: 'workspace_id' },
  marketPains: { table: 'market_pains', scope: 'workspace_id' },
  competitorFindings: { table: 'competitor_findings', scope: 'workspace_id' },
};

const MAX_LIMIT = 5000;

/**
 * Per-workspace limits for DB actions that spend money, call a provider or drain a queue. Generic
 * reads are deliberately not limited: a database write on every read would cost more than it saves.
 * Windows are ten minutes; adjust here, not in the migration.
 */
const DB_ACTION_RATE_LIMITS: Record<string, { max: number; windowSeconds: number }> = {
  'assistant-chat': { max: 60, windowSeconds: 600 },
  'assistant-eval-step': { max: 60, windowSeconds: 600 },
  'assistant-propose': { max: 120, windowSeconds: 600 },
  'comms-queue': { max: 600, windowSeconds: 600 },
  'social-publish': { max: 60, windowSeconds: 600 },
  'social-tick': { max: 60, windowSeconds: 600 },
  'job-step': { max: 120, windowSeconds: 600 },
  'templates-sync': { max: 30, windowSeconds: 600 },
  // An upload costs a bucket write and up to 5 MiB of memory; the cap is generous for a person
  // attaching files to an idea and low enough that the action cannot be used as free storage.
  'attachment-upload': { max: 120, windowSeconds: 600 },
  'social-replies-sync': { max: 30, windowSeconds: 600 },
  'social-metrics-sync': { max: 30, windowSeconds: 600 },
  'social-ads-sync': { max: 30, windowSeconds: 600 },
  // Website checks perform bounded outbound fetches; cap each workspace independently.
  'website-check': { max: 20, windowSeconds: 600 },
  // External search spends provider credits and must be bounded per workspace.
  'web-search-run': { max: 20, windowSeconds: 600 },
  'channel-feed-sync': { max: 30, windowSeconds: 600 },
  'comms-ingest': { max: 120, windowSeconds: 600 },
  'comms-results': { max: 120, windowSeconds: 600 },
  'comms-log': { max: 120, windowSeconds: 600 },
  'assistant-provider-test': { max: 10, windowSeconds: 600 },
  'assistant-provider-retest': { max: 10, windowSeconds: 600 },
  'assistant-provider-probe': { max: 10, windowSeconds: 600 },
  'assistant-provider-models': { max: 10, windowSeconds: 600 },
  'assistant-enrich-company': { max: 10, windowSeconds: 600 },
};

// Generic hard deletion is intentionally limited to disposable saved-view configuration.
// Files require storage cleanup, API tokens require revocation, and business/history records
// must use their domain lifecycle instead of bypassing retention and audit rules.
const GENERIC_HARD_DELETE_TABLES = new Set(['saved_views']);

async function recordGenericLifecycleAudit(
  client: PoolClient,
  user: AuthUser,
  action: 'delete' | 'soft_delete',
  table: string,
  id: string,
  previousValues: Record<string, unknown>,
  newValues: Record<string, unknown>,
  changedFields: string[],
): Promise<void> {
  await client.query(
    `insert into crm.audit_logs
      (id, workspace_id, actor_type, actor_label, action, entity, entity_id, previous_values, new_values, changed_fields)
     values ($1, $2, 'user', $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
    [
      randomUUID(),
      user.uid,
      user.email ?? user.uid,
      action,
      table,
      id,
      JSON.stringify(previousValues),
      JSON.stringify(newValues),
      changedFields,
    ],
  );
}

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------

let pool: Pool | null = null;

/**
 * One isolate answers several requests, and a database client belongs to the request that opened
 * it: the next request to reuse one is told "Cannot perform I/O on behalf of a different request",
 * or waits on a socket that will never answer until the runtime cancels the invocation. The Worker
 * therefore runs each request inside its own scope, and that scope gets its own pool. The Express
 * host, the Vercel functions and the test suites run outside any scope and keep the one shared pool
 * they always had, so nothing about them changes.
 */
const requestDbScope = new AsyncLocalStorage<{ pool: Pool | null }>();

export interface RequestDbPool {
  /** Ends the pool this request opened. Safe to call more than once. */
  close(): Promise<void>;
}

/** Runs one request in its own database scope, and ends the pool it opened when the call returns. */
export function runWithRequestDbPool<T>(run: (db: RequestDbPool) => Promise<T>): Promise<T> {
  return requestDbScope.run({ pool: null }, async () => {
    const scope = requestDbScope.getStore() as { pool: Pool | null };
    const close = async () => {
      const opened = scope.pool;
      scope.pool = null;
      if (opened) await opened.end().catch(() => undefined);
    };
    try {
      return await run({ close });
    } finally {
      await close();
    }
  });
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set');
  }
  // Remote PostgreSQL connections must validate the server certificate.
  // Explicit sslmode=disable is reserved for local disposable databases.
  const connectionOptions = pgConnectionOptions(connectionString);
  const created = new Pool({
    ...connectionOptions,
    max: 4,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  // A pool with no error listener turns any idle-client failure into an unhandled 'error' event, and
  // an unhandled event ends the process. A database restart or failover therefore took the whole API
  // down instead of degrading it: the caller got a dead socket rather than a 503 it could retry.
  // Counted, logged once per kind, and the pool replaces the client on the next request.
  created.on('error', (error) => {
    increment('crm_db_errors_total', { action: 'pool' });
    logDbError('pool', error);
  });
  return created;
}

function getPool(): Pool {
  const scope = requestDbScope.getStore();
  if (scope) {
    scope.pool ??= createPool();
    return scope.pool;
  }
  pool ??= createPool();
  return pool;
}

/** The shared pool, for modules that need SQL the collection API does not cover (the assistant). */
export function getDbPool(): Pool {
  return getPool();
}

/**
 * Atomic, database-backed fixed-window limiter shared by Express and Vercel instances.
 * The caller supplies an authenticated Firebase UID and a small, server-owned action key.
 * Missing migration/schema is intentionally an error (fail closed at the API boundary).
 */
/** Actions the shared limiter stores. Mirrors the CHECK maintained by migrations 0023 and 0032. */
export type RateLimitAction =
  | 'email-send'
  | 'sheets-fetch'
  | 'assistant-chat'
  | 'assistant-eval-step'
  | 'assistant-propose'
  | 'comms-queue'
  | 'social-publish'
  | 'social-tick'
  | 'job-step'
  | 'templates-sync'
  | 'social-replies-sync'
  | 'social-metrics-sync'
  | 'social-ads-sync'
  | 'channel-feed-read'
  | 'website-check'
  | 'web-search-run'
  | 'channel-feed-sync'
  | 'comms-ingest'
  | 'comms-results'
  | 'comms-log'
  | 'assistant-provider-test'
  | 'assistant-provider-retest'
  | 'assistant-provider-probe'
  | 'assistant-provider-models'
  | 'assistant-enrich-company';

export async function consumeApiRateLimit(
  workspaceId: string,
  action: RateLimitAction,
  maxRequests: number,
  windowSeconds: number,
): Promise<boolean> {
  const safeMax = Math.max(1, Math.min(Math.trunc(maxRequests), 1000));
  const safeWindow = Math.max(1, Math.min(Math.trunc(windowSeconds), 86400));
  const result = await getPool().query(
    `insert into crm.api_rate_limits (workspace_id, action, window_started_at, request_count, updated_at)
     values ($1, $2, now(), 1, now())
     on conflict (workspace_id, action) do update
       set window_started_at = case
             when crm.api_rate_limits.window_started_at <= now() - ($4 * interval '1 second')
               then now()
             else crm.api_rate_limits.window_started_at
           end,
           request_count = case
             when crm.api_rate_limits.window_started_at <= now() - ($4 * interval '1 second')
               then 1
             else crm.api_rate_limits.request_count + 1
           end,
           updated_at = now()
       where crm.api_rate_limits.window_started_at <= now() - ($4 * interval '1 second')
          or crm.api_rate_limits.request_count < $3
     returning request_count`,
    [workspaceId, action, safeMax, safeWindow],
  );
  return result.rowCount === 1;
}

export async function closeDbPool(): Promise<void> {
  const scope = requestDbScope.getStore();
  if (scope?.pool) {
    const scoped = scope.pool;
    scope.pool = null;
    await scoped.end();
  }
  if (pool) {
    await pool.end();
    pool = null;
  }
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export interface AuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

const tokenCache = new Map<string, { user: AuthUser; expiresAt: number }>();
// Parallel collection reads share the same Firebase ID token. Coalesce cold
// verification so six reference-data requests do not all call Identity Toolkit
// concurrently before any one of them can populate the short-lived cache.
const tokenVerificationInFlight = new Map<string, Promise<AuthUser | null>>();
const TOKEN_TTL_MS = 5 * 60 * 1000;

function headerValue(headers: Record<string, string | string[] | undefined>, name: string): string {
  const raw = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0] ?? '';
  return raw ?? '';
}

/**
 * Verify a Firebase ID token. Identity Toolkit's accounts:lookup both validates
 * the signature/expiry and returns the uid, so nothing here trusts the payload.
 */
async function verifyIdToken(idToken: string): Promise<AuthUser | null> {
  const cached = tokenCache.get(idToken);
  if (cached && cached.expiresAt > Date.now()) return cached.user;
  if (cached) tokenCache.delete(idToken);

  const inFlight = tokenVerificationInFlight.get(idToken);
  if (inFlight) return inFlight;

  const verification = (async (): Promise<AuthUser | null> => {
    // The second name is what the deployed API project may still hold; drop it once only the first is set.
    const apiKey = process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY;
    if (!apiKey) throw new Error('FIREBASE_API_KEY is not set');

    const response = await fetch(identityToolkitLookupUrl(apiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const account = payload.users?.[0];
    if (!account?.localId) return null;

    const user: AuthUser = {
      uid: account.localId,
      email: account.email ?? null,
      emailVerified: account.emailVerified === true,
    };
    if (tokenCache.size > 500) tokenCache.clear();
    // Identity Toolkit validated the signature. The payload is read only to
    // cap cache lifetime; it is never used to derive the authenticated UID.
    const expiresAt = firebaseTokenCacheExpiry(idToken);
    if (expiresAt !== null) tokenCache.set(idToken, { user, expiresAt });
    return user;
  })();

  tokenVerificationInFlight.set(idToken, verification);
  try {
    return await verification;
  } finally {
    if (tokenVerificationInFlight.get(idToken) === verification) {
      tokenVerificationInFlight.delete(idToken);
    }
  }
}

/**
 * Whether this address may use the product at all.
 *
 * `ALLOWED_EMAILS` is a comma-separated list. Anyone can sign in to the Firebase project with a
 * Google account, so without the list a stranger gets a workspace of their own. Empty means no
 * list, which is how a developer's machine and the tests run.
 */
function isAllowedEmail(email: string | null): boolean {
  const allowed = (process.env.ALLOWED_EMAILS ?? '').split(',').map((entry) => entry.trim().toLowerCase()).filter(Boolean);
  return allowed.length === 0 || (email !== null && allowed.includes(email.toLowerCase()));
}

export async function authenticateRequest(
  headers: Record<string, string | string[] | undefined>,
  options: { requireVerifiedEmail?: boolean } = { requireVerifiedEmail: true },
): Promise<DbApiResult | AuthUser> {
  const header = headerValue(headers, 'authorization');
  const match = /^Bearer (.+)$/i.exec(header.trim());
  if (!match) return { status: 401, body: { error: 'Authentication required.' } };

  let user: AuthUser | null = null;
  try {
    user = await verifyIdToken(match[1]);
  } catch {
    console.error('Firebase ID token verification is unavailable.');
    return { status: 503, body: { error: 'Authentication service is temporarily unavailable.' } };
  }
  if (!user) return { status: 401, body: { error: 'Invalid or expired session.' } };
  // Verified email is a mandatory boundary for every database/API identity.
  // Keep the options argument for source compatibility, but do not allow callers
  // to weaken this requirement.
  void options;
  if (!user.emailVerified) {
    return { status: 403, body: { error: 'Verify your email address to continue.' } };
  }
  if (!isAllowedEmail(user.email)) {
    return { status: 403, body: { error: 'This account does not have access to this workspace.' } };
  }
  return user;
}

async function authenticate(
  headers: Record<string, string | string[] | undefined>,
): Promise<DbApiResult | AuthUser> {
  return authenticateRequest(headers, { requireVerifiedEmail: true });
}

// ---------------------------------------------------------------------------
// Name + column handling
// ---------------------------------------------------------------------------

function toSnake(field: string): string {
  if (field === 'ownerId') return 'workspace_id';
  return field.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

function toCamel(column: string): string {
  if (column === 'workspace_id') return 'ownerId';
  return column.replace(/_([a-z0-9])/g, (_all, letter: string) => letter.toUpperCase());
}

const columnCache = new Map<string, Set<string>>();

async function tableColumns(client: Pool | PoolClient, table: string): Promise<Set<string>> {
  const cached = columnCache.get(table);
  if (cached) return cached;
  const result = await client.query<{ column_name: string }>(
    `select column_name from information_schema.columns
      where table_schema = 'crm' and table_name = $1`,
    [table],
  );
  const columns = new Set(result.rows.map((row) => row.column_name));
  columnCache.set(table, columns);
  return columns;
}

export function resolveCollection(name: unknown): { table: string; scope: 'workspace_id' | 'id' } {
  const key = typeof name === 'string' ? name : '';
  const found = COLLECTIONS[key];
  if (!found) throw new DbError(400, `Unknown collection: ${key}`);
  return found;
}

class DbError extends Error {
  status: number;
  /** A refusal the screen has to say in the owner's language carries a code; the message stays for logs. */
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

function normalizeWriteValue(value: unknown): unknown {
  if (value === SERVER_TIMESTAMP) return new Date().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => normalizeWriteValue(item));
  if (value && typeof value === 'object') return JSON.stringify(value);
  return value;
}

function normalizeWhereValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => (item instanceof Date ? item.toISOString() : item));
  if (value && typeof value === 'object') return JSON.stringify(value);
  return value;
}

interface WhereClause {
  field: string;
  op: string;
  value: unknown;
}

interface OrderClause {
  field: string;
  direction: 'asc' | 'desc';
}

interface QueryBody {
  collection?: unknown;
  where?: WhereClause[];
  orderBy?: OrderClause[];
  limit?: number;
  startAfter?: { id?: string; values?: Record<string, unknown> } | null;
}

async function buildFilters(
  client: Pool | PoolClient,
  table: string,
  where: WhereClause[] | undefined,
  params: unknown[],
): Promise<string[]> {
  const columns = await tableColumns(client, table);
  const clauses: string[] = [];
  for (const condition of where ?? []) {
    const column = toSnake(String(condition.field ?? ''));
    if (!columns.has(column)) {
      throw new DbError(400, `Unknown field ${condition.field} on ${table}`);
    }
    const op = String(condition.op ?? '==');
    if (op === '==') {
      if (condition.value === null) {
        clauses.push(`t.${column} is null`);
      } else {
        params.push(normalizeWhereValue(condition.value));
        clauses.push(`t.${column} = $${params.length}`);
      }
    } else if (op === '!=') {
      params.push(normalizeWhereValue(condition.value));
      clauses.push(`t.${column} <> $${params.length}`);
    } else if (op === 'in' || op === 'array-contains-any') {
      const list = Array.isArray(condition.value) ? condition.value : [];
      if (!list.length) {
        clauses.push('false');
      } else if (op === 'in') {
        params.push(normalizeWhereValue(list));
        clauses.push(`t.${column} = any($${params.length})`);
      } else {
        params.push(normalizeWhereValue(list));
        clauses.push(`t.${column} && $${params.length}`);
      }
    } else if (op === 'array-contains') {
      params.push(normalizeWhereValue(condition.value));
      clauses.push(`$${params.length} = any(t.${column})`);
    } else if (['>', '>=', '<', '<='].includes(op)) {
      params.push(normalizeWhereValue(condition.value));
      clauses.push(`t.${column} ${op} $${params.length}`);
    } else {
      throw new DbError(400, `Unsupported operator ${op}`);
    }
  }
  return clauses;
}

async function buildOrderBy(
  client: Pool | PoolClient,
  table: string,
  orderBy: OrderClause[] | undefined,
): Promise<string> {
  const columns = await tableColumns(client, table);
  const parts: string[] = [];
  for (const order of orderBy ?? []) {
    const column = toSnake(String(order.field ?? ''));
    if (!columns.has(column)) throw new DbError(400, `Unknown order field ${order.field}`);
    const direction = order.direction === 'asc' ? 'asc' : 'desc';
    parts.push(`t.${column} ${direction}`);
  }
  parts.push('t.id desc');
  return parts.join(', ');
}

function rowToDoc(row: Record<string, unknown>): { id: string; data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  for (const [column, value] of Object.entries(row)) {
    data[toCamel(column)] = value;
  }
  return { id: String(row.id), data };
}

// ---------------------------------------------------------------------------
// Workspace bootstrap
// ---------------------------------------------------------------------------

async function ensureWorkspace(client: Pool | PoolClient, user: AuthUser): Promise<void> {
  // Keep the user heartbeat and workspace upsert in one database round trip.
  // This helper is reserved for explicit write/bootstrap and specialized read
  // entry points that still require legacy workspace self-provisioning.
  await client.query(
    `with ensured_user as (
       insert into crm.users (id, email, last_seen_at)
       values ($1, $2, now())
       on conflict (id) do update
         set email = coalesce(excluded.email, crm.users.email),
             last_seen_at = now()
       returning id
     )
     insert into crm.workspaces (id, owner_id, owner_email)
     select id, id, $2 from ensured_user
     on conflict (id) do nothing`,
    [user.uid, user.email],
  );
}

/**
 * Provision the caller's tenant row before workspace-scoped infrastructure is touched (the
 * rate-limit table references it). Only for authenticated entry points that do not bootstrap.
 */
export async function ensureWorkspaceFor(user: AuthUser): Promise<void> {
  await ensureWorkspace(getPool(), user);
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

/**
 * Builds a lexicographic cursor predicate for the requested sort fields,
 * followed by the deterministic id DESC tie-breaker from buildOrderBy.
 * Fields must be validated against the table column allow-list by the caller.
 * PostgreSQL's default NULL ordering is preserved (ASC NULLS LAST, DESC NULLS FIRST).
 */
export function buildKeysetCursorPredicate(
  order: Array<{
    field: string;
    direction: 'asc' | 'desc';
    valueParam: number;
    isNull: boolean;
  }>,
  idParam: number,
): string {
  const disjunctions: string[] = [];
  const equalPrefix: string[] = [];

  for (const clause of order) {
    const value = '$' + clause.valueParam;
    const afterValue = clause.isNull
      ? clause.direction === 'desc'
        ? `t.${clause.field} IS NOT NULL`
        : 'false'
      : clause.direction === 'asc'
        ? `(t.${clause.field} > ${value} OR t.${clause.field} IS NULL)`
        : `t.${clause.field} < ${value}`;

    const branch = equalPrefix.length
      ? `(${[...equalPrefix, afterValue].join(' AND ')})`
      : afterValue.startsWith('(')
        ? afterValue
        : `(${afterValue})`;
    disjunctions.push(branch);
    equalPrefix.push(`t.${clause.field} IS NOT DISTINCT FROM ${value}`);
  }

  const idBranch = `(${[...equalPrefix, 't.id < $' + idParam].join(' AND ')})`;
  if (disjunctions.length === 0) return idBranch;
  disjunctions.push(idBranch);
  return `(${disjunctions.join(' OR ')})`;
}

async function runQuery(user: AuthUser, body: QueryBody): Promise<DbApiResult> {
  const { table, scope } = resolveCollection(body.collection);
  // Read handlers are intentionally side-effect free. Workspace provisioning belongs
  // to the authenticated bootstrap/write path; repeating two upserts before every
  // query adds latency to every request and multiplies across parallel reference reads.
  const client = getPool();

  const params: unknown[] = [user.uid];
  const filters = await buildFilters(client, table, body.where, params);
  const order = await buildOrderBy(client, table, body.orderBy);
  const limit = Math.min(Math.max(Number(body.limit) || 100, 1), MAX_LIMIT);

  const whereParts = [`t.${scope} = $1`, ...filters];

  if (body.startAfter) {
    const columns = await tableColumns(client, table);
    const cursorOrder: Array<{
      field: string;
      direction: 'asc' | 'desc';
      valueParam: number;
      isNull: boolean;
    }> = [];

    for (const clause of body.orderBy ?? []) {
      const field = toSnake(String(clause.field ?? ''));
      if (!columns.has(field)) {
        throw new DbError(400, `Unknown cursor order field ${clause.field}`);
      }

      const cursorValue =
        clause.field === 'id'
          ? body.startAfter.id
          : body.startAfter.values?.[clause.field];
      if (cursorValue === undefined) {
        throw new DbError(400, `Cursor is missing order value for ${clause.field}`);
      }

      params.push(normalizeWhereValue(cursorValue));
      cursorOrder.push({
        field,
        direction: clause.direction === 'asc' ? 'asc' : 'desc',
        valueParam: params.length,
        isNull: cursorValue === null,
      });
    }

    if (!body.startAfter.id) {
      throw new DbError(400, 'Cursor is missing document id');
    }
    params.push(body.startAfter.id);
    whereParts.push(buildKeysetCursorPredicate(cursorOrder, params.length));
  }

  params.push(limit);
  const sql = `select to_jsonb(t) as doc from crm.${table} t
                where ${whereParts.join(' and ')}
                order by ${order}
                limit $${params.length}`;
  const result = await client.query<{ doc: Record<string, unknown> }>(sql, params);
  return { status: 200, body: { docs: result.rows.map((row) => rowToDoc(row.doc)) } };
}

async function runGet(user: AuthUser, body: QueryBody & { id?: unknown }): Promise<DbApiResult> {
  const { table, scope } = resolveCollection(body.collection);
  // Keep reads free of workspace/user upserts; the caller's authenticated
  // bootstrap or write path is responsible for provisioning the workspace.
  const client = getPool();
  const result = await client.query<{ doc: Record<string, unknown> }>(
    `select to_jsonb(t) as doc from crm.${table} t where t.${scope} = $1 and t.id = $2 limit 1`,
    [user.uid, String(body.id ?? '')],
  );
  const row = result.rows[0];
  return { status: 200, body: { doc: row ? rowToDoc(row.doc) : null } };
}

/**
 * Every reference set the dashboard needs, in one round trip.
 *
 * The dashboard fans out to sectors, countries, regions, pipeline stages, sources and tags before it
 * can paint a form. Each used to be its own `query` request, so a cold load made six parallel calls
 * (twelve with the second consumer), and on a cold function every one of them paid the full path and
 * queued on the same pool - the slowest of them outliving its socket. Nothing about the data needs
 * six round trips: they are six small reads of the same workspace, and one statement returns them.
 *
 * The per-collection `query` action is untouched. This is an addition for the screens that want the
 * whole set, not a replacement for the callers that want one collection.
 */
const REFERENCE_SETS = [
  { key: 'sectors', collection: 'sectors', limit: 100 },
  { key: 'countries', collection: 'countries', limit: 100 },
  { key: 'regions', collection: 'regions', limit: 500 },
  { key: 'pipelineStages', collection: 'pipelineStages', limit: 300 },
  { key: 'sources', collection: 'sources', limit: 100 },
  { key: 'tags', collection: 'tags', limit: 200 },
] as const;

async function runReferenceData(user: AuthUser): Promise<DbApiResult> {
  const client = getPool();
  // One statement, six scalar subqueries, one round trip. The limit per set is the same bound the
  // individual reads used, so a workspace cannot pull more rows through this door than through the
  // one it replaces.
  const selects = REFERENCE_SETS.map((set) => {
    const { table, scope } = resolveCollection(set.collection);
    const limit = Math.min(set.limit, MAX_LIMIT);
    return `(select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
               from (select * from crm.${table} t where t.${scope} = $1 limit ${limit}) t) as ${toSnake(set.key)}`;
  });
  const result = await client.query<Record<string, Array<Record<string, unknown>>>>(
    `select ${selects.join(',\n       ')}`,
    [user.uid],
  );
  const row = result.rows[0] ?? {};
  const body: Record<string, unknown> = {};
  for (const set of REFERENCE_SETS) {
    const docs = (row[toSnake(set.key)] ?? []) as Array<Record<string, unknown>>;
    body[set.key] = docs.map((document) => rowToDoc(document));
  }
  return { status: 200, body };
}

async function runCount(user: AuthUser, body: QueryBody): Promise<DbApiResult> {
  const { table, scope } = resolveCollection(body.collection);
  const client = getPool();
  const params: unknown[] = [user.uid];
  const filters = await buildFilters(client, table, body.where, params);
  const whereParts = [`t.${scope} = $1`, ...filters];
  const result = await client.query<{ count: string }>(
    `select count(*)::text as count from crm.${table} t where ${whereParts.join(' and ')}`,
    params,
  );
  return { status: 200, body: { count: Number(result.rows[0]?.count ?? 0) } };
}

export interface WriteOp {
  op: 'set' | 'update' | 'delete';
  collection?: unknown;
  id?: unknown;
  data?: Record<string, unknown>;
}

async function runWrite(user: AuthUser, body: { ops?: WriteOp[] }): Promise<DbApiResult> {
  const ops = Array.isArray(body.ops) ? body.ops : [];
  if (!ops.length) throw new DbError(400, 'No operations');
  if (ops.length > 500) throw new DbError(400, 'Too many operations in one batch');

  const client = await getPool().connect();
  try {
    await client.query('begin');
    await executeWriteOps(client, user, ops);
    await client.query('commit');
    return { status: 200, body: { ok: true, count: ops.length } };
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    // One failed operation aborts the whole transaction, so the batch is what identifies it. This
    // names the collections next to the database's own words from safeDbApiError.
    console.error(
      `db write failed ${JSON.stringify({
        ops: ops.length,
        collections: [...new Set(ops.map((op) => String(op.collection ?? '')))],
      })}`,
    );
    throw err;
  } finally {
    client.release();
  }
}

/**
 * The one executor of write operations. runWrite wraps it in a transaction for a human edit, and
 * applying an approved proposal runs the same operations through it inside its own transaction.
 */
type RelationshipRule = {
  table: string;
  column: string;
  array?: boolean;
  activeOnly?: boolean;
  activeColumn?: 'is_deleted' | 'is_active';
  /** The market level a newly selected sector has to be. */
  sectorLevel?: 'type';
};

/**
 * Server-side relationship allowlist for generic CRM writes.
 * All identifiers below are source-controlled constants; values remain parameterized.
 * This prevents a valid workspace-owned child from being attached to a foreign/deleted parent.
 */
const WRITE_RELATIONSHIPS: Record<string, RelationshipRule[]> = {
  companies: [
    { table: 'sectors', column: 'sector_id', activeColumn: 'is_active', sectorLevel: 'type' },
    { table: 'countries', column: 'country_id', activeColumn: 'is_active' },
    { table: 'regions', column: 'governorate_id', activeColumn: 'is_active' },
    { table: 'regions', column: 'city_id', activeColumn: 'is_active' },
    { table: 'regions', column: 'area_id', activeColumn: 'is_active' },
    { table: 'sources', column: 'source_id', activeColumn: 'is_active' },
    { table: 'tags', column: 'tag_ids', array: true },
  ],
  contacts: [{ table: 'companies', column: 'company_id', activeOnly: true }],
  opportunities: [
    { table: 'companies', column: 'company_id', activeOnly: true },
    { table: 'sectors', column: 'sector_id', activeColumn: 'is_active', sectorLevel: 'type' },
    { table: 'pipeline_stages', column: 'stage_id' },
  ],
  activities: [
    { table: 'companies', column: 'company_id', activeOnly: true },
    { table: 'contacts', column: 'contact_id', activeOnly: true },
    { table: 'opportunities', column: 'opportunity_id', activeOnly: true },
  ],
  attachments: [
    { table: 'companies', column: 'company_id', activeOnly: true },
    { table: 'opportunities', column: 'opportunity_id', activeOnly: true },
  ],
  pipeline_stages: [{ table: 'sectors', column: 'sector_id', activeColumn: 'is_active', sectorLevel: 'type' }],
  sectors: [{ table: 'sectors', column: 'parent_id', activeColumn: 'is_active' }],
  regions: [
    { table: 'countries', column: 'country_id', activeColumn: 'is_active' },
    { table: 'regions', column: 'parent_id', activeColumn: 'is_active' },
  ],
  import_rows: [{ table: 'import_batches', column: 'batch_id' }],
  // Evidence is workspace-private. The row's foreign key names evidence_sources(id) alone, so without
  // this rule a link could point at another workspace's source and the coverage query would hand it
  // back as if it were this workspace's evidence.
  competitor_evidence_links: [{ table: 'evidence_sources', column: 'source_id' }],
  // The same hole one table over: a service names a competitor by id alone, and a finding cites evidence
  // sources by id alone. Both are resolved against this workspace before the row is written.
  competitor_services: [{ table: 'competitors', column: 'competitor_id', activeOnly: true }],
  competitor_findings: [
    { table: 'competitors', column: 'competitor_id', activeOnly: true },
    { table: 'evidence_sources', column: 'evidence_source_ids', array: true },
  ],
};

async function validateWriteRelationships(
  client: PoolClient,
  workspaceId: string,
  table: string,
  assignments: Array<{ column: string; value: unknown }>,
  changedColumns: Set<string> = new Set(assignments.map((item) => item.column)),
): Promise<void> {
  const rules = WRITE_RELATIONSHIPS[table];
  if (!rules?.length) return;

  for (const rule of rules) {
    const assignment = assignments.find((item) => item.column === rule.column);
    if (!assignment || assignment.value === null || assignment.value === undefined) continue;

    const values = rule.array
      ? (Array.isArray(assignment.value) ? assignment.value : [])
      : [assignment.value];
    if (rule.array && !Array.isArray(assignment.value)) {
      throw new DbError(400, `Invalid relationship value for ${table}.`, 'INVALID_RELATIONSHIP');
    }
    const ids = values.map((value) => String(value)).filter(Boolean);
    if (!ids.length) continue;

    // Soft-deleted CRM parents are never valid links. Lookup activation is
    // enforced when a relationship is newly selected, while unchanged legacy
    // links remain editable after an administrator deactivates a lookup value.
    const activeClause = rule.activeOnly
      ? ' and coalesce(is_deleted, false) = false'
      : rule.activeColumn && changedColumns.has(rule.column)
        ? ' and coalesce(is_active, false) = true'
        : '';
    const levelClause = rule.sectorLevel && changedColumns.has(rule.column) ? ` and level = '${rule.sectorLevel}'` : '';
    const result = await client.query<{ id: string }>(
      `select id from crm.${rule.table}
        where workspace_id = $1 and id = any($2::text[])${activeClause}${levelClause}
         order by id
         for share`,
      [workspaceId, ids],
    );
    const found = new Set(result.rows.map((row) => String(row.id)));
    const invalid = ids.filter((id) => !found.has(id));
    if (invalid.length) {
      throw new DbError(
        400,
        `One or more related records are missing, deleted, or outside this workspace (${table}.${rule.column}).`,
        'INVALID_RELATIONSHIP',
      );
    }
  }

  // Cross-entity consistency: every contact/opportunity linked to an activity,
  // and every opportunity linked to an attachment, must belong to its company.
  const values = new Map(assignments.map((item) => [item.column, item.value]));
  const companyId = values.get('company_id');
  const consistencyChecks: Array<{ table: string; id: unknown }> = [];
  if (table === 'activities') {
    consistencyChecks.push(
      { table: 'contacts', id: values.get('contact_id') },
      { table: 'opportunities', id: values.get('opportunity_id') },
    );
  } else if (table === 'attachments') {
    consistencyChecks.push({ table: 'opportunities', id: values.get('opportunity_id') });
  }
  if (companyId != null) {
    for (const related of consistencyChecks) {
      if (related.id == null) continue;
      const match = await client.query(
        `select 1 from crm.${related.table}
          where workspace_id = $1 and id = $2 and company_id = $3
            and coalesce(is_deleted, false) = false`,
        [workspaceId, String(related.id), String(companyId)],
      );
      if (match.rowCount === 0) {
        throw new DbError(400, 'Related records must belong to the same company.', 'RELATIONSHIP_MISMATCH');
      }
    }
  }

  // Geographic hierarchy is a domain invariant, not just a tenant lookup:
  // governorate -> city -> area, with every selected region in the company's country.
  if (table === 'companies' && ['country_id', 'governorate_id', 'city_id', 'area_id'].some((column) => changedColumns.has(column))) {
    const countryId = values.get('country_id');
    const governorateId = values.get('governorate_id');
    const cityId = values.get('city_id');
    const areaId = values.get('area_id');
    const selectedRegions = [
      { id: governorateId, field: 'governorate_id', level: 'governorate' },
      { id: cityId, field: 'city_id', level: 'city' },
      { id: areaId, field: 'area_id', level: 'area' },
    ];
    const regionRows = new Map<string, { country_id: string; parent_id: string | null; level: string }>();
    for (const selected of selectedRegions) {
      if (selected.id == null) continue;
      const requireActive = changedColumns.has(selected.field)
        || (selected.field === 'city_id' && changedColumns.has('area_id'));
      const result = await client.query<{ id: string; country_id: string; parent_id: string | null; level: string }>(
        `select id, country_id, parent_id, level
           from crm.regions
          where workspace_id = $1 and id = $2${requireActive ? ' and is_active = true' : ''}
          for share`,
        [workspaceId, String(selected.id)],
      );
      const region = result.rows[0];
      if (!region) {
        throw new DbError(400, `Selected region is not active or is outside this workspace (${selected.field}).`, 'INVALID_RELATIONSHIP');
      }
      if (region.level !== selected.level || String(region.country_id) !== String(countryId)) {
        throw new DbError(400, 'Selected regions must match the expected level and company country.', 'RELATIONSHIP_MISMATCH');
      }
      regionRows.set(selected.field, region);
    }
    const city = regionRows.get('city_id');
    const governorate = regionRows.get('governorate_id');
    const area = regionRows.get('area_id');
    if (governorate && governorate.parent_id !== null) {
      throw new DbError(400, 'A selected governorate must be a root region.', 'RELATIONSHIP_MISMATCH');
    }
    if (city) {
      if (!city.parent_id) {
        throw new DbError(400, 'A selected city must have a governorate parent.', 'RELATIONSHIP_MISMATCH');
      }
      const requireActiveParent = changedColumns.has('city_id')
        || changedColumns.has('governorate_id')
        || changedColumns.has('area_id');
      const cityParent = await client.query<{ level: string; country_id: string }>(
        `select level, country_id from crm.regions
          where workspace_id = $1 and id = $2${requireActiveParent ? ' and is_active = true' : ''}
          for share`,
        [workspaceId, city.parent_id],
      );
      if (!cityParent.rowCount || cityParent.rows[0].level !== 'governorate'
        || String(cityParent.rows[0].country_id) !== String(countryId)) {
        throw new DbError(400, 'A selected city must belong to an active governorate in the company country.', 'RELATIONSHIP_MISMATCH');
      }
      if (governorate && city.parent_id !== String(governorateId)) {
        throw new DbError(400, 'The selected city must belong to the selected governorate.', 'RELATIONSHIP_MISMATCH');
      }
    }
    if (area) {
      // The same area is seeded two ways in this database: under its city in the code seed, and
      // directly under the governorate in workspaces whose rows predate those city rows. The stored
      // triple has to match whichever shape this workspace's own parent rows have, and nothing else.
      const expectedParent = expectedAreaParent(
        cityId == null ? null : String(cityId),
        governorateId == null ? null : String(governorateId),
      );
      if (!expectedParent || area.parent_id !== expectedParent) {
        throw new DbError(
          400,
          'The selected area must belong to the selected city or governorate.',
          'RELATIONSHIP_MISMATCH',
        );
      }
    }
  }

  // Do not leave active child regions attached to an inactive parent. The
  // current region row is already locked FOR UPDATE by executeWriteOps; child
  // creation/reparenting takes FOR SHARE on this parent, so the check is race-safe.
  if (table === 'regions' && changedColumns.has('is_active') && values.get('is_active') === false) {
    const regionId = values.get('id');
    if (regionId != null) {
      const activeChildren = await client.query<{ id: string }>(
        `select id from crm.regions
          where workspace_id = $1 and parent_id = $2 and is_active = true
          order by id`,
        [workspaceId, String(regionId)],
      );
      if (activeChildren.rowCount) {
        throw new DbError(409, 'Cannot deactivate a region while it has active child regions.', 'REGION_HAS_ACTIVE_CHILDREN');
      }
    }
  }

  // Region records have a strict, acyclic one-level parent chain. A parent must
  // be active, in the same country and exactly one level above the child.
  if (table === 'regions' && (['level', 'parent_id', 'country_id'].some((column) => changedColumns.has(column))
    || (changedColumns.has('is_active') && values.get('is_active') === true))) {
    const level = values.get('level');
    const parentId = values.get('parent_id');
    const countryId = values.get('country_id');
    const expectedParentLevel: Record<string, string | null> = {
      governorate: null,
      city: 'governorate',
      area: 'city',
    };
    if (typeof level !== 'string' || !Object.prototype.hasOwnProperty.call(expectedParentLevel, level)) {
      throw new DbError(400, 'Region level must be governorate, city, or area.', 'RELATIONSHIP_MISMATCH');
    }
    const expected = expectedParentLevel[level];
    if (expected === null && parentId != null) {
      throw new DbError(400, 'A governorate cannot have a parent region.', 'RELATIONSHIP_MISMATCH');
    }
    if (expected !== null) {
      if (parentId == null) {
        throw new DbError(400, 'A city or area must have its parent region.', 'RELATIONSHIP_MISMATCH');
      }
      const requireActiveParent = changedColumns.has('parent_id')
        || changedColumns.has('level')
        || changedColumns.has('country_id')
        || (changedColumns.has('is_active') && values.get('is_active') === true);
      const parent = await client.query<{ level: string; country_id: string }>(
        `select level, country_id from crm.regions
          where workspace_id = $1 and id = $2${requireActiveParent ? ' and is_active = true' : ''}
          for share`,
        [workspaceId, String(parentId)],
      );
      if (!parent.rowCount) {
        throw new DbError(400, 'Parent region must be active and belong to this workspace.', 'INVALID_RELATIONSHIP');
      }
      if (parent.rows[0].level !== expected || String(parent.rows[0].country_id) !== String(countryId)) {
        throw new DbError(400, 'Parent region must be one level above and in the same country.', 'RELATIONSHIP_MISMATCH');
      }
    }
  }

  // The market tree is business -> niche -> type. A type may wait outside a niche; a niche may not wait
  // outside a business. Everything else points at types, so a row never changes level once it exists.
  if (table === 'sectors') {
    const id = values.get('id');
    const level = values.get('level') ?? 'type';
    if (changedColumns.has('level') && id != null) {
      throw new DbError(400, 'The level of a market entry is fixed when it is created.', 'RELATIONSHIP_MISMATCH');
    }
    if (changedColumns.has('level') || changedColumns.has('parent_id')) {
      const parentLevel = new Map<unknown, string | null>([['business', null], ['niche', 'business'], ['type', 'niche']]).get(level);
      if (parentLevel === undefined) {
        throw new DbError(400, 'Market level must be business, niche, or type.', 'RELATIONSHIP_MISMATCH');
      }
      const parentId = values.get('parent_id');
      if (parentId == null ? level === 'niche' : parentLevel === null) {
        throw new DbError(400, 'A niche needs a business above it, and a business has nothing above it.', 'RELATIONSHIP_MISMATCH');
      }
      if (parentId != null) {
        const parent = await client.query('select 1 from crm.sectors where workspace_id = $1 and id = $2 and level = $3', [
          workspaceId,
          String(parentId),
          parentLevel,
        ]);
        if (!parent.rowCount) {
          throw new DbError(400, 'A niche sits under a business and a type under a niche.', 'RELATIONSHIP_MISMATCH');
        }
      }
    }
    if (id != null && changedColumns.has('is_active') && values.get('is_active') === false) {
      const child = await client.query('select 1 from crm.sectors where workspace_id = $1 and parent_id = $2 and is_active limit 1', [
        workspaceId,
        String(id),
      ]);
      if (child.rowCount) {
        throw new DbError(409, 'Cannot deactivate a market entry while something active sits under it.', 'SECTOR_HAS_ACTIVE_CHILDREN');
      }
    }
  }

  // A selected opportunity stage must belong to the opportunity's sector and
  // its persisted code must match the denormalized stageCode used by the board.
  if (table === 'opportunities' && ['stage_id', 'sector_id', 'stage_code'].some((column) => changedColumns.has(column))) {
    const stageId = values.get('stage_id');
    if (stageId != null) {
      const stage = await client.query<{ sector_id: string; code: string }>(
        `select sector_id, code from crm.pipeline_stages
          where workspace_id = $1 and id = $2
          for share`,
        [workspaceId, String(stageId)],
      );
      if (!stage.rowCount) {
        throw new DbError(400, 'Selected pipeline stage is outside this workspace.', 'INVALID_RELATIONSHIP');
      }
      if (String(stage.rows[0].sector_id) !== String(values.get('sector_id'))
        || String(stage.rows[0].code) !== String(values.get('stage_code'))) {
        throw new DbError(400, 'Opportunity stage must match its sector and stage code.', 'RELATIONSHIP_MISMATCH');
      }
    }
  }
}

export async function executeWriteOps(client: PoolClient, user: AuthUser, ops: WriteOp[]): Promise<void> {
  await ensureWorkspace(client, user);
  // The demo workspace a reviewer signs into is read-only, refused here rather than in the screen so
  // no route, dialog or agent can write into it. Reads stay open, so every tab still shows its data.
  const workspace = await client.query<{ is_demo: boolean }>('select is_demo from crm.workspaces where id = $1', [user.uid]);
  const demo = Boolean(workspace.rows[0]?.is_demo);
  for (const op of ops) {
      const { table, scope } = resolveCollection(op.collection);
      // The app opens by writing its own workspace record, which a demo workspace must still be able to
      // do or it cannot boot at all. Everything that is business data is refused.
      if (demo && table !== 'workspaces') {
        throw new DbError(403, 'This is a demo workspace: it can be read but not changed.', 'DEMO_READ_ONLY');
      }
      const id = String(op.id ?? '');
      if (!id) throw new DbError(400, 'Every operation needs an id');
      // ID-scoped collections (users and workspaces) are self-only.
      if (scope === 'id' && id !== user.uid) {
        throw new DbError(403, 'You can only modify your own identity and workspace records.', 'WORKSPACE_ACCESS_DENIED');
      }

      if (op.op === 'delete') {
        if (scope === 'id') {
          throw new DbError(403, 'Identity and workspace records cannot be deleted through generic writes.', 'ID_SCOPED_DELETE_FORBIDDEN');
        }

        const columns = await tableColumns(client, table);
        if (columns.has('is_deleted')) {
          const current = await client.query<{ is_deleted: boolean }>(
            `select is_deleted from crm.${table} where ${scope} = $1 and id = $2 for update`,
            [user.uid, id],
          );
          if (!current.rows[0] || current.rows[0].is_deleted) continue;

          const assignments = ['is_deleted = true'];
          if (columns.has('deleted_at')) assignments.push('deleted_at = coalesce(deleted_at, now())');
          if (columns.has('updated_at')) assignments.push('updated_at = now()');
          const updated = await client.query(
            `update crm.${table} set ${assignments.join(', ')} where ${scope} = $1 and id = $2 and is_deleted = false returning id`,
            [user.uid, id],
          );
          if (updated.rowCount) {
            await recordGenericLifecycleAudit(
              client, user, 'soft_delete', table, id,
              { isDeleted: false }, { isDeleted: true },
              ['isDeleted', ...(columns.has('deleted_at') ? ['deletedAt'] : [])],
            );
          }
          continue;
        }

        if (GENERIC_HARD_DELETE_TABLES.has(table)) {
          const existing = await client.query(
            `select id from crm.${table} where ${scope} = $1 and id = $2 for update`,
            [user.uid, id],
          );
          if (!existing.rowCount) continue;
          await client.query(`delete from crm.${table} where ${scope} = $1 and id = $2`, [user.uid, id]);
          await recordGenericLifecycleAudit(
            client, user, 'delete', table, id,
            { exists: true }, { exists: false }, ['deleted'],
          );
          continue;
        }

        throw new DbError(
          403,
          'This record requires its dedicated lifecycle handler; generic hard deletion is disabled.',
          'LIFECYCLE_DELETE_REQUIRES_HANDLER',
        );
      }

      const columns = await tableColumns(client, table);
      const data = op.data ?? {};
      const assignments: Array<{ column: string; value: unknown }> = [];
      for (const [field, rawValue] of Object.entries(data)) {
        if (field === 'id') continue;
        if (rawValue === undefined) continue;
        let column = toSnake(field);
        // Expansion provenance is changed through the delivery link command.
        if (table === 'opportunities' && column === 'source_delivery_project_id') continue;
        // The workspace document's ownerId maps to owner_id; both it and workspace_id
        // are server-controlled tenant-boundary fields and must never be caller-writable.
        if (column === 'workspace_id' && !columns.has('workspace_id') && columns.has('owner_id')) {
          column = 'owner_id';
        }
        if (table === 'workspaces' && column === 'is_demo') {
          if (rawValue !== demo) {
            throw new DbError(400, 'Demo workspace status is server-controlled.', 'IMMUTABLE_WORKSPACE_FLAG');
          }
          continue;
        }
        if (column === 'workspace_id' || column === 'owner_id') {
          if (rawValue !== user.uid) {
            throw new DbError(400, 'Workspace ownership must match the authenticated identity.', 'IMMUTABLE_OWNERSHIP_FIELD');
          }
          continue;
        }
        if (!columns.has(column)) throw new DbError(400, `Unknown field ${field} on ${table}`);
        assignments.push({ column, value: normalizeWriteValue(rawValue) });
      }

      let relationshipAssignments = assignments;
      let changedRelationshipColumns = new Set(assignments.map((item) => item.column));
      if (scope === 'workspace_id' && (op.op === 'set' || op.op === 'update')) {
        const current = await client.query<Record<string, unknown>>(
          `select * from crm.${table} where id = $1 and workspace_id = $2 limit 1 for update`,
          [id, user.uid],
        );
        if (current.rows[0]) {
          const merged = new Map<string, unknown>(Object.entries(current.rows[0]));
          changedRelationshipColumns = new Set(
            assignments
              .filter((item) => String(current.rows[0][item.column] ?? '') !== String(item.value ?? ''))
              .map((item) => item.column),
          );
          for (const assignment of assignments) merged.set(assignment.column, assignment.value);
          relationshipAssignments = [...merged.entries()].map(([column, value]) => ({ column, value }));
        }
      }
      await validateWriteRelationships(client, user.uid, table, relationshipAssignments, changedRelationshipColumns);

      if (op.op === 'set') {
        const insertColumns = [...assignments.map((item) => item.column)];
        const values = assignments.map((item) => item.value);
        if (table === 'workspaces' && columns.has('owner_id')) {
          // The owner is authenticated above and cannot be caller-controlled. Include it on
          // insert so a NOT NULL owner_id is satisfied even when the client upserts its workspace.
          insertColumns.push('owner_id');
          values.push(user.uid);
        }
        if (scope === 'workspace_id') {
          insertColumns.unshift('workspace_id');
          values.unshift(user.uid);
        }
        insertColumns.unshift('id');
        values.unshift(id);
        const placeholders = values.map((_value, index) => `$${index + 1}`);
        const updates = assignments.map((item) => `${item.column} = excluded.${item.column}`);
        if (scope === 'workspace_id') {
          // An ID collision is only an upsert when the existing row already belongs to
          // this workspace. A foreign tenant's row yields no RETURNING row and is refused.
          const conflictAssignments = updates.length ? updates.join(', ') : `id = crm.${table}.id`;
          const sql = `insert into crm.${table} (${insertColumns.join(', ')})
                       values (${placeholders.join(', ')})
                       on conflict (id) do update set ${conflictAssignments}
                       where crm.${table}.workspace_id = excluded.workspace_id
                       returning id`;
          const result = await client.query<{ id: string }>(sql, values);
          if (result.rowCount === 0) {
            throw new DbError(409, 'The record ID is already owned by another workspace.', 'WORKSPACE_CONFLICT');
          }
        } else {
          const sql = `insert into crm.${table} (${insertColumns.join(', ')})
                       values (${placeholders.join(', ')})
                       ${updates.length ? `on conflict (id) do update set ${updates.join(', ')}` : 'on conflict (id) do nothing'}`;
          await client.query(sql, values);
        }
      } else if (op.op === 'update') {
        if (!assignments.length) continue;
        const params: unknown[] = [id];
        if (scope === 'workspace_id') params.push(user.uid);
        const setSql = assignments
          .map((item) => {
            params.push(item.value);
            return setAssignmentSql(table, item.column, params.length);
          })
          .join(', ');
        const whereSql =
          scope === 'workspace_id' ? `id = $1 and workspace_id = $2` : `id = $1`;
        await client.query(`update crm.${table} set ${setSql} where ${whereSql}`, params);
      } else {
        throw new DbError(400, `Unsupported operation ${String(op.op)}`);
      }
    }
}

/**
 * One call for the board: every open opportunity plus the company fields the
 * board groups by, and the counts the dashboard needs, all from SQL.
 */

interface DashboardBody {
  market?: unknown;
  place?: unknown;
  weekAgo?: unknown;
  startOfToday?: unknown;
  endOfToday?: unknown;
  next7Days?: unknown;
}
export async function runDashboard(user: AuthUser, body: DashboardBody): Promise<DbApiResult> {
  const client = getPool();
  await ensureWorkspace(client, user);
  const dateValue = (value: unknown, fallback: Date) => {
    const parsed = typeof value === 'string' ? new Date(value) : fallback;
    if (Number.isNaN(parsed.getTime())) throw new DbError(400, 'Invalid dashboard date boundary.');
    return parsed.toISOString();
  };
  const now = new Date();
  const weekAgo = dateValue(body.weekAgo, new Date(now.getTime() - 7 * 86400000));
  const startOfToday = dateValue(body.startOfToday, new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const endOfToday = dateValue(body.endOfToday, new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999));
  const next7Days = dateValue(body.next7Days, new Date(new Date(endOfToday).getTime() + 7 * 86400000));
  // The figures are for the market and the place in the header, like every list (BR-74). A company is
  // in scope by its own sector and region; a deal or an activity by its company's. Imports and the
  // audit trail stay workspace-wide: they are about the account, not a market.
  const inScope = (params: unknown[], column: string) => {
    const clauses = scopeClauses(body, 'sc', (value) => '$' + params.push(value));
    return clauses.length
      ? ` and ${column} in (select sc.id from crm.companies sc where sc.workspace_id = $1 and ${clauses.join(' and ')})`
      : '';
  };
  const summaryParams: unknown[] = [user.uid, weekAgo];
  const summaryScope = inScope(summaryParams, 'id');
  const websiteParams: unknown[] = [user.uid];
  const websiteScope = inScope(websiteParams, 'id');
  const regionParams: unknown[] = [user.uid];
  const regionScope = inScope(regionParams, 'c.id');
  const aggregateParams: unknown[] = [user.uid];
  const aggregateScope = inScope(aggregateParams, 'company_id');
  const topParams: unknown[] = [user.uid];
  const topScope = inScope(topParams, 'company_id');
  const dueParams: unknown[] = [user.uid, startOfToday, endOfToday, next7Days];
  const dueScope = inScope(dueParams, 'company_id');
  const recentParams: unknown[] = [user.uid];
  const recentScope = inScope(recentParams, 't.company_id');
  let dashboardQueryCount = 0;
  const dashboardStartedAt = Date.now();
  const measured = async <T extends { rows: unknown[] }>(name: string, run: () => Promise<T>): Promise<T> => {
    const started = Date.now();
    const queryIndex = ++dashboardQueryCount;
    try {
      const result = await run();
      console.debug('[dashboard-query]', {
        name,
        durationMs: Date.now() - started,
        rowCount: result.rows.length,
        queryIndex,
      });
      return result;
    } catch (error) {
      console.warn('[dashboard-query]', {
        name,
        durationMs: Date.now() - started,
        queryIndex,
        outcome: 'failed',
        errorType: error instanceof Error ? error.name : 'unknown',
      });
      throw error;
    }
  };
  const [companyTotals, websiteGroups, regionGroups, opportunityGroups, topDeals, activityDue, imports, activities, audits] = await Promise.all([
    measured('companies.summary', () => client.query(
      'select count(*) filter (where is_deleted = false)::text as total_companies, count(*) filter (where is_deleted = false and created_at >= $2)::text as added_this_week from crm.companies where workspace_id = $1' + summaryScope,
      summaryParams,
    )),
    measured('companies.website_breakdown', () => client.query(
      "select coalesce(website_status, 'unknown') as status, count(*)::text as count from crm.companies where workspace_id = $1 and is_deleted = false" + websiteScope + " group by coalesce(website_status, 'unknown')",
      websiteParams,
    )),
    measured('companies.region_breakdown', () => client.query(
      `select c.country_id,
              coalesce(c.governorate_id, explicit_city.parent_id, explicit_area_parent.parent_id,
                case when inferred_region.level = 'governorate' then inferred_region.id when inferred_region.level = 'city' then inferred_region.parent_id when inferred_region.level = 'area' then inferred_parent.parent_id end) as governorate_id,
              coalesce(c.city_id,
                case when inferred_region.level = 'city' then inferred_region.id
                     when inferred_region.level = 'area' then inferred_region.parent_id end,
                explicit_area.parent_id) as city_id,
              coalesce(c.area_id, case when inferred_region.level = 'area' then inferred_region.id end) as area_id,
              c.region_label, count(*)::text as count
         from crm.companies c
         left join crm.regions explicit_city
           on explicit_city.id = c.city_id and explicit_city.workspace_id = c.workspace_id
         left join crm.regions explicit_area
           on explicit_area.id = c.area_id and explicit_area.workspace_id = c.workspace_id
         left join crm.regions explicit_area_parent
           on explicit_area_parent.id = explicit_area.parent_id and explicit_area_parent.workspace_id = c.workspace_id
         left join lateral (
           select r.id, r.level, r.parent_id
             from crm.regions r
            where r.workspace_id = c.workspace_id and r.country_id = c.country_id
              and ((nullif(c.region_label, '') is not null and
                    (lower(c.region_label) like '%' || lower(r.name_ar) || '%' or lower(c.region_label) like '%' || lower(r.name_en) || '%'))
                or (nullif(c.address, '') is not null and
                    (lower(c.address) like '%' || lower(r.name_ar) || '%' or lower(c.address) like '%' || lower(r.name_en) || '%')))
            order by case
                    when nullif(c.region_label, '') is not null and r.level in ('city', 'area') and
                      (lower(c.region_label) like '%' || lower(r.name_ar) || '%' or lower(c.region_label) like '%' || lower(r.name_en) || '%') then 0
                    when nullif(c.address, '') is not null and r.level in ('city', 'area') and
                      (lower(c.address) like '%' || lower(r.name_ar) || '%' or lower(c.address) like '%' || lower(r.name_en) || '%') then 1
                    when nullif(c.region_label, '') is not null and
                      (lower(c.region_label) like '%' || lower(r.name_ar) || '%' or lower(c.region_label) like '%' || lower(r.name_en) || '%') then 2
                    else 3 end,
                    case r.level when 'area' then 3 when 'city' then 2 else 1 end desc,
                    length(r.name_ar) desc
            limit 1
         ) inferred_region on true
         left join crm.regions inferred_parent on inferred_parent.id = inferred_region.parent_id and inferred_parent.workspace_id = c.workspace_id
        where c.workspace_id = $1 and c.is_deleted = false${regionScope}
        group by c.country_id,
          coalesce(c.governorate_id, explicit_city.parent_id, explicit_area_parent.parent_id,
            case when inferred_region.level = 'governorate' then inferred_region.id when inferred_region.level = 'city' then inferred_region.parent_id when inferred_region.level = 'area' then inferred_parent.parent_id end),
          coalesce(c.city_id,
            case when inferred_region.level = 'city' then inferred_region.id
                 when inferred_region.level = 'area' then inferred_region.parent_id end,
            explicit_area.parent_id),
          coalesce(c.area_id, case when inferred_region.level = 'area' then inferred_region.id end),
          c.region_label`,
      regionParams,
    )),
    measured('opportunities.aggregates', () => client.query(
      `with source as (
         select stage_code, sector_id, currency, status,
                case when estimated_value > 0 then estimated_value else 0 end as value,
                case when probability > 0 then least(greatest(probability, 0), 100)
                     when status = 'won' then 100
                     when status = 'lost' then 0
                     else case stage_code
                       when 'new' then 10 when 'contacted' then 20 when 'qualified' then 40
                       when 'proposal_demo' then 60 when 'negotiation' then 80
                       when 'won' then 100 when 'lost' then 0 when 'deferred' then 25
                       else 20 end
                end as probability
           from crm.opportunities
          where workspace_id = $1 and is_deleted = false${aggregateScope}
       ), calculated as (
         select *, round(value * probability / 100) as weighted_value from source
       )
       select stage_code, sector_id, currency,
              count(*)::text as total_count,
              sum(value)::text as estimated_value,
              sum(weighted_value)::text as weighted_value,
              count(*) filter (where status = 'open')::text as open_count,
              sum(value) filter (where status = 'open')::text as open_value,
              sum(weighted_value) filter (where status = 'open')::text as open_weighted_value,
              coalesce(sum(probability) filter (where status = 'open'), 0)::text as open_probability_sum,
              count(*) filter (where status = 'open' and value > 0)::text as valued_open_count,
              coalesce(sum(weighted_value) filter (where status = 'open' and (probability >= 60 or stage_code in ('proposal_demo', 'negotiation'))), 0)::text as committed_value,
              coalesce(sum(value) filter (where status = 'won'), 0)::text as won_value,
              coalesce(sum(value) filter (where status not in ('won', 'lost')), 0)::text as sector_open_value
         from calculated
        group by stage_code, sector_id, currency`,
      aggregateParams,
    )),
    measured('opportunities.top_deals', () => client.query(
      `with source as (
         select id, company_id, company_name, title, stage_code, currency, status,
                case when estimated_value > 0 then estimated_value else 0 end as value,
                case when probability > 0 then least(greatest(probability, 0), 100)
                     when status = 'won' then 100 when status = 'lost' then 0
                     else case stage_code when 'new' then 10 when 'contacted' then 20
                       when 'qualified' then 40 when 'proposal_demo' then 60
                       when 'negotiation' then 80 when 'won' then 100
                       when 'lost' then 0 when 'deferred' then 25 else 20 end
                end as probability
           from crm.opportunities
          where workspace_id = $1 and is_deleted = false and status = 'open' and estimated_value > 0${topScope}
       )
       , ranked as (
         select id, company_id, company_name, title, stage_code, value::text as estimated_value,
                round(value * probability / 100)::text as weighted_value,
                probability, coalesce(currency, 'EGP') as currency,
                row_number() over (
                  partition by coalesce(currency, 'EGP')
                  order by round(value * probability / 100) desc, id desc
                ) as rn
           from source
       )
       select id, company_id, company_name, title, stage_code, estimated_value,
              weighted_value, probability, currency
         from ranked
        where rn <= 5
        order by weighted_value::numeric desc, id desc`,
      topParams,
    )),
    measured('activities.due_summary', () => client.query(
      `select
         count(*) filter (where due_at < $2)::text as overdue_count,
         count(*) filter (where due_at >= $2 and due_at <= $3)::text as due_today_count,
         count(*) filter (where due_at > $3 and due_at <= $4)::text as upcoming_7_days_count
       from crm.activities
      where workspace_id = $1 and is_completed = false and due_at is not null${dueScope}`,
      dueParams,
    )),
    measured('imports.recent', () => client.query(
      'select id, to_jsonb(t) as doc from crm.import_batches t where workspace_id = $1 order by created_at desc, id desc limit 5',
      [user.uid],
    )),
    measured('activities.recent', () => client.query(
      `select id, to_jsonb(t) as doc from crm.activities t where workspace_id = $1${recentScope} order by occurred_at desc, id desc limit 8`,
      recentParams,
    )),
    measured('audit_logs.recent', () => client.query(
      'select id, to_jsonb(t) as doc from crm.audit_logs t where workspace_id = $1 order by created_at desc, id desc limit 8',
      [user.uid],
    )),
  ]);
  const dashboardRowsReturned =
    companyTotals.rows.length + websiteGroups.rows.length + regionGroups.rows.length +
    opportunityGroups.rows.length + topDeals.rows.length + activityDue.rows.length +
    imports.rows.length + activities.rows.length + audits.rows.length;
  console.info('[dashboard-summary]', {
    queryCount: dashboardQueryCount,
    durationMs: Date.now() - dashboardStartedAt,
    rowsReturned: dashboardRowsReturned,
  });
  const row = companyTotals.rows[0] as Record<string, unknown> | undefined;
  const due = activityDue.rows[0] as Record<string, unknown> | undefined;
  return { status: 200, body: {
    totalCompanies: Number(row?.total_companies ?? 0),
    addedThisWeekCount: Number(row?.added_this_week ?? 0),
    websiteCounts: websiteGroups.rows,
    regionGroups: regionGroups.rows,
    opportunityGroups: opportunityGroups.rows,
    topDeals: topDeals.rows,
    dueTodayCount: Number(due?.due_today_count ?? 0),
    overdueCount: Number(due?.overdue_count ?? 0),
    upcoming7DaysCount: Number(due?.upcoming_7_days_count ?? 0),
    recentImports: imports.rows.map((item) => rowToDoc((item as { doc: Record<string, unknown> }).doc)),
    recentActivities: activities.rows.map((item) => rowToDoc((item as { doc: Record<string, unknown> }).doc)),
    recentAuditLogs: audits.rows.map((item) => rowToDoc((item as { doc: Record<string, unknown> }).doc)),
  }};
}

export async function runBoard(
  user: AuthUser,
  scope: { market?: unknown; place?: unknown } = {},
): Promise<DbApiResult> {
  const client = getPool();
  await ensureWorkspace(client, user);
  // A deal is in the market and the place of its company.
  const params: unknown[] = [user.uid];
  const inScope = ['', ...scopeClauses(scope, 'c', (value) => '$' + params.push(value))].join(' and ');
  const companyInScope = inScope
    ? `t.company_id in (select c.id from crm.companies c where c.workspace_id = $1${inScope})`
    : 'true';

  const [opportunities, companies, counts] = await Promise.all([
    client.query<{ doc: Record<string, unknown> }>(
      `select to_jsonb(t) as doc from crm.opportunities t
        where t.workspace_id = $1 and t.is_deleted = false and ${companyInScope}
        order by t.updated_at desc, t.id desc`,
      params,
    ),
    client.query<{ doc: Record<string, unknown> }>(
      `select jsonb_build_object(
                'id', c.id,
                'ownerId', c.workspace_id,
                'nameAr', c.name_ar,
                'nameEn', c.name_en,
                'governorateId', c.governorate_id,
                'countryId', c.country_id,
                'cityId', c.city_id,
                'areaId', c.area_id,
                'regionLabel', c.region_label,
                'propertyType', c.property_type,
                'websiteStatus', c.website_status,
                'currentStageCode', c.current_stage_code,
                'updatedAt', c.updated_at
              ) as doc
         from crm.companies c
        where c.workspace_id = $1 and c.is_deleted = false${inScope}
        order by c.updated_at desc, c.id desc`,
      params,
    ),
    client.query<{
      companies: string;
      open_opportunities: string;
      activities_due: string;
      pipeline_value: string | null;
    }>(
      `select
         (select count(*) from crm.companies where workspace_id = $1 and is_deleted = false)::text as companies,
         (select count(*) from crm.opportunities where workspace_id = $1 and is_deleted = false and status = 'open')::text as open_opportunities,
         (select count(*) from crm.activities where workspace_id = $1 and is_completed = false)::text as activities_due,
         (select coalesce(sum(estimated_value), 0) from crm.opportunities where workspace_id = $1 and is_deleted = false and status = 'open')::text as pipeline_value`,
      [user.uid],
    ),
  ]);

  const summary = counts.rows[0];
  return {
    status: 200,
    body: {
      opportunities: opportunities.rows.map((row) => rowToDoc(row.doc)),
      companies: companies.rows.map((row) => rowToDoc(row.doc)),
      counts: {
        companies: Number(summary?.companies ?? 0),
        openOpportunities: Number(summary?.open_opportunities ?? 0),
        activitiesDue: Number(summary?.activities_due ?? 0),
        pipelineValue: Number(summary?.pipeline_value ?? 0),
      },
    },
  };
}



interface ActivitiesListBody {
  market?: unknown;
  place?: unknown;
  /** `follow-ups`: open ones due before `before`, the most overdue first. Anything else: the newest. */
  mode?: unknown;
  before?: unknown;
  limit?: unknown;
}

/**
 * The activities of the market and the place in the header (BR-74). An activity is in scope by its
 * company, the same rule as deals and contacts, so a follow-up for a hostel is not listed under hotels.
 */
export async function runActivitiesList(user: AuthUser, body: ActivitiesListBody): Promise<DbApiResult> {
  const client = getPool();
  await ensureWorkspace(client, user);
  const followUps = body.mode === 'follow-ups';
  const limit = Math.min(Math.max(Number(body.limit) || (followUps ? 1000 : 500), 1), 1000);
  const params: unknown[] = [user.uid];
  const clauses = ['t.workspace_id = $1'];
  if (followUps) {
    const before = typeof body.before === 'string' ? new Date(body.before) : new Date();
    if (Number.isNaN(before.getTime())) throw new DbError(400, 'Invalid follow-up boundary.');
    params.push(before.toISOString());
    clauses.push('t.is_completed = false', 't.due_at is not null', `t.due_at < $${params.length}`);
  }
  const scoped = scopeClauses(body, 'sc', (value) => '$' + params.push(value));
  if (scoped.length) {
    clauses.push(`t.company_id in (select sc.id from crm.companies sc where sc.workspace_id = $1 and ${scoped.join(' and ')})`);
  }
  params.push(limit);
  const rows = await client.query<{ doc: Record<string, unknown> }>(
    `select to_jsonb(t) as doc from crm.activities t
      where ${clauses.join(' and ')}
      order by ${followUps ? 't.due_at asc' : 't.occurred_at desc'}, t.id desc
      limit $${params.length}`,
    params,
  );
  return { status: 200, body: { activities: rows.rows.map((row) => rowToDoc(row.doc)) } };
}

interface CompaniesPageBody {
  filters?: Record<string, unknown>; page?: unknown; pageSize?: unknown;
  search?: unknown; sortBy?: unknown; sortDir?: unknown; locale?: unknown;
  cursor?: { sortValue?: unknown; id?: unknown } | null;
}
const COMPANY_SORT_COLUMNS: Record<string, (locale: string) => string> = {
  updatedAt: () => 'coalesce(c.updated_at, c.created_at)',
  name: (locale) => locale === 'ar' ? "coalesce(c.name_ar, c.name_en, '')" : "coalesce(c.name_en, c.name_ar, '')",
  sector: (locale) => locale === 'ar' ? "coalesce(sector.name_ar, '')" : "coalesce(sector.name_en, '')",
  location: (locale) => "concat_ws(' ', country.name_" + (locale === 'ar' ? 'ar' : 'en') + ", governorate.name_" + (locale === 'ar' ? 'ar' : 'en') + ", city.name_" + (locale === 'ar' ? 'ar' : 'en') + ", area.name_" + (locale === 'ar' ? 'ar' : 'en') + ", c.region_label, c.address)",
  roomCount: () => 'c.room_count',
  websiteStatus: () => "coalesce(c.website_status, '')",
  stage: () => 'coalesce(stage_position.position, 99)',
  lastContactAt: () => 'c.last_contact_at',
};
export function buildCompanyCursorPredicate(
  sortColumn: string,
  sortDirection: 'asc' | 'desc',
  valueParam: number,
  idParam: number,
  sortValue: unknown,
): string {
  const allowed = new Set(Object.values(COMPANY_SORT_COLUMNS).flatMap((resolve) => [resolve('ar'), resolve('en')]));
  if (!allowed.has(sortColumn)) throw new Error('Unsupported companies cursor sort column.');
  const comparison = sortDirection === 'asc' ? '>' : '<';
  if (sortValue === null || sortValue === undefined) {
    return '(' + sortColumn + ' is null and c.id ' + comparison + ' $' + idParam + ')';
  }
  return '((' + sortColumn + ' ' + comparison + ' $' + valueParam +
    ' or ' + sortColumn + ' is null) or (' + sortColumn + ' = $' + valueParam +
    ' and c.id ' + comparison + ' $' + idParam + '))';
}
export function normalizeCompanyFilterText(value: string): string {
  return value.normalize('NFKC')
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[َ-ّْٰۖ-ۭـ]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}\s+.-]/gu, ' ').replace(/\s+/g, ' ').trim();
}
export function companySearchExpression(): string {
  const source = 'أإآٱىة٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
  const target = 'اااايه01234567890123456789';
  const marks = '[َ-ّْٰۖ-ۭـ]';
  return "lower(regexp_replace(translate(concat_ws(' ', c.name_ar, c.name_en, c.normalized_name, c.search_text, c.address, c.region_label, c.phone, c.phone_e164, c.email, c.website, c.demo_url, c.property_type, array_to_string(array(select tag.name_ar || ' ' || tag.name_en from crm.tags tag where tag.workspace_id = c.workspace_id and tag.id = any(c.tag_ids)), ' '), sector.name_ar, sector.name_en, country.name_ar, country.name_en, governorate.name_ar, governorate.name_en, city.name_ar, city.name_en, area.name_ar, area.name_en), '" + source + "', '" + target + "'), '" + marks + "', '', 'g'))";
}
/**
 * A sort key from the request body names one of a fixed set of columns; it never selects a function
 * to call. This switch is the whole allowlist, and an unknown key falls back to updatedAt.
 */
function companySortColumn(sortBy: unknown, locale: string): string {
  switch (String(sortBy ?? 'updatedAt')) {
    case 'name': return COMPANY_SORT_COLUMNS.name(locale);
    case 'sector': return COMPANY_SORT_COLUMNS.sector(locale);
    case 'location': return COMPANY_SORT_COLUMNS.location(locale);
    case 'roomCount': return COMPANY_SORT_COLUMNS.roomCount(locale);
    case 'websiteStatus': return COMPANY_SORT_COLUMNS.websiteStatus(locale);
    case 'stage': return COMPANY_SORT_COLUMNS.stage(locale);
    case 'lastContactAt': return COMPANY_SORT_COLUMNS.lastContactAt(locale);
    default: return COMPANY_SORT_COLUMNS.updatedAt(locale);
  }
}

async function runCompaniesPage(user: AuthUser, body: CompaniesPageBody): Promise<DbApiResult> {
  const client = getPool();
  await ensureWorkspace(client, user);
  const filters = body.filters && typeof body.filters === 'object' ? body.filters : {};
  const pageSize = Math.min(Math.max(Number(body.pageSize) || 25, 1), 100);
  const page = Math.min(Math.max(Number(body.page) || 1, 1), 100_000);
  const offset = (page - 1) * pageSize;
  const locale = body.locale === 'ar' ? 'ar' : 'en';
  const sortDirection = body.sortDir === 'asc' ? 'asc' : 'desc';
  const sortColumn = companySortColumn(body.sortBy, locale);
  const params: unknown[] = [user.uid];
  const clauses = ['c.workspace_id = $1'];
  if (filters.includeDeleted !== true) clauses.push('c.is_deleted = false');
  const add = (value: unknown) => { params.push(value); return '$' + params.length; };
  clauses.push(...scopeClauses(filters, 'c', add));
  for (const key of ['sectorId', 'countryId', 'sourceId'] as const) {
    const value = filters[key];
    if (typeof value === 'string' && value) {
      const column = key === 'sectorId' ? 'sector_id' : key === 'countryId' ? 'country_id' : 'source_id';
      clauses.push('c.' + column + ' = ' + add(value));
    }
  }
  const normalizeRegionSql = (expression: string) => {
    const source = 'أإآٱىة٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
    const target = 'اااايه01234567890123456789';
    const marks = '[َ-ّْٰۖ-ۭـ]';
    return "lower(regexp_replace(translate(coalesce(" + expression + ", ''), '" + source + "', '" + target + "'), '" + marks + "', '', 'g'))";
  };
  for (const key of ['governorateId', 'cityId', 'areaId'] as const) {
    const value = filters[key];
    if (typeof value !== 'string' || !value) continue;
    const p = add(value);
    const regionTextMatch =
      "(" + normalizeRegionSql('c.region_label') + " like '%' || " + normalizeRegionSql('matched_region.name_ar') + " || '%' or " +
      normalizeRegionSql('c.region_label') + " like '%' || " + normalizeRegionSql('matched_region.name_en') + " || '%' or " +
      normalizeRegionSql('c.address') + " like '%' || " + normalizeRegionSql('matched_region.name_ar') + " || '%' or " +
      normalizeRegionSql('c.address') + " like '%' || " + normalizeRegionSql('matched_region.name_en') + " || '%')";
    const inferred = (predicate: string) =>
      "exists (select 1 from crm.regions matched_region where matched_region.workspace_id = c.workspace_id and matched_region.country_id = c.country_id and " + regionTextMatch + " and " + predicate + ")";
    if (key === 'governorateId') {
      clauses.push("(c.governorate_id = " + p + " or exists (select 1 from crm.regions r where r.workspace_id = c.workspace_id and r.id = c.city_id and r.parent_id = " + p + ") or exists (select 1 from crm.regions r join crm.regions parent on parent.id = r.parent_id and parent.workspace_id = r.workspace_id where r.workspace_id = c.workspace_id and r.id = c.area_id and parent.parent_id = " + p + ") or " + inferred("(matched_region.id = " + p + " or matched_region.parent_id = " + p + " or exists (select 1 from crm.regions matched_parent where matched_parent.id = matched_region.parent_id and matched_parent.parent_id = " + p + "))") + ")");
    } else if (key === 'cityId') {
      clauses.push("(c.city_id = " + p + " or exists (select 1 from crm.regions r where r.workspace_id = c.workspace_id and r.id = c.area_id and r.parent_id = " + p + ") or " + inferred("(matched_region.id = " + p + " or matched_region.parent_id = " + p + ")") + ")");
    } else {
      clauses.push("(c.area_id = " + p + " or " + inferred("matched_region.id = " + p) + ")");
    }
  }
  if (typeof filters.propertyType === 'string' && filters.propertyType.trim()) {
    const propertyType = normalizeCompanyFilterText(filters.propertyType);
    if (propertyType) {
      add(propertyType);
      const source = 'أإآٱىة٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
      const target = 'اااايه01234567890123456789';
      const marks = '[َ-ّْٰۖ-ۭـ]';
      const normalizedPropertyType = "lower(regexp_replace(translate(coalesce(c.property_type, ''), '" + source + "', '" + target + "'), '" + marks + "', '', 'g'))";
      clauses.push(normalizedPropertyType + " like '%' || $" + params.length + " || '%'");
    }
  }
  if (typeof filters.websiteStatus === 'string' && filters.websiteStatus) clauses.push('c.website_status = ' + add(filters.websiteStatus));
  if (filters.demoFilter === 'with_demo') clauses.push("nullif(trim(c.demo_url), '') is not null");
  if (filters.demoFilter === 'without_demo') clauses.push("(c.demo_url is null or trim(c.demo_url) = '')");
  if (typeof filters.stageCode === 'string' && filters.stageCode) clauses.push('c.current_stage_code = ' + add(filters.stageCode));
  if (typeof filters.tagId === 'string' && filters.tagId) clauses.push(add(filters.tagId) + ' = any(c.tag_ids)');
  if (filters.missingWebsite === true) clauses.push("(c.website_status = 'none' or nullif(trim(c.website), '') is null)");
  if (filters.missingPhone === true) clauses.push("(nullif(trim(c.phone_e164), '') is null and nullif(trim(c.phone), '') is null)");
  if (Number(filters.noContactDays) > 0) {
    const days = Math.min(Math.floor(Number(filters.noContactDays)), 3650);
    clauses.push("(c.last_contact_at is null or c.last_contact_at <= now() - (" + add(days) + " * interval '1 day'))");
  }
  const search = typeof body.search === 'string' ? body.search.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 120) : '';
  for (const token of search.split(' ').filter(Boolean).slice(0, 8)) {
    const p = add(token);
    const expression = companySearchExpression();
    if (token.startsWith('ال') && token.length > 3) {
      const bare = add(token.slice(2));
      clauses.push('(' + expression + " like '%' || " + p + " || '%' or " + expression + " like '%' || " + bare + " || '%')");
    } else clauses.push(expression + " like '%' || " + p + " || '%'");
  }
  const joins = ' left join crm.sectors sector on sector.id = c.sector_id and sector.workspace_id = c.workspace_id' +
    ' left join crm.countries country on country.id = c.country_id and country.workspace_id = c.workspace_id' +
    ' left join crm.regions governorate on governorate.id = c.governorate_id and governorate.workspace_id = c.workspace_id' +
    ' left join crm.regions city on city.id = c.city_id and city.workspace_id = c.workspace_id' +
    ' left join crm.regions area on area.id = c.area_id and area.workspace_id = c.workspace_id' +
    " left join lateral (select min(ps.position) as position from crm.pipeline_stages ps where ps.workspace_id = c.workspace_id and ps.sector_id = c.sector_id and ps.code = coalesce(c.current_stage_code, 'new')) stage_position on true";
  const whereSql = clauses.join(' and ');
  const countResult = await client.query<{ count: string }>(
    'select count(*)::text as count from crm.companies c ' + joins + ' where ' + whereSql, params,
  );
  const cursor = body.cursor && typeof body.cursor === 'object' ? body.cursor : null;
  const pageParams: unknown[] = [...params];
  let cursorSql = '';
  if (cursor) {
    if (typeof cursor.id !== 'string' || !cursor.id || !Object.prototype.hasOwnProperty.call(cursor, 'sortValue')) {
      throw new DbError(400, 'Invalid companies page cursor.');
    }
    let valueParam: number;
    let idParam: number;
    if (cursor.sortValue === null || cursor.sortValue === undefined) {
      // A NULL sort value needs only the ID tie-breaker parameter.
      pageParams.push(cursor.id);
      idParam = pageParams.length;
      valueParam = idParam;
    } else {
      pageParams.push(cursor.sortValue);
      valueParam = pageParams.length;
      pageParams.push(cursor.id);
      idParam = pageParams.length;
    }
    cursorSql = ' and ' + buildCompanyCursorPredicate(sortColumn, sortDirection, valueParam, idParam, cursor.sortValue);
  }
  pageParams.push(pageSize + 1);
  const limitParam = pageParams.length;
  let offsetSql = '';
  if (!cursor && page > 1) { pageParams.push(offset); offsetSql = ' offset $' + pageParams.length; }
  const rows = await client.query<{ id: string; doc: Record<string, unknown>; cursor_sort_value: unknown }>(
    'select c.id, to_jsonb(c) as doc, ' + sortColumn + ' as cursor_sort_value from crm.companies c ' + joins +
    ' where ' + whereSql + cursorSql + ' order by ' + sortColumn + ' ' + sortDirection + ' nulls last, c.id ' + sortDirection +
    ' limit $' + limitParam + offsetSql, pageParams,
  );
  const totalCount = Number(countResult.rows[0]?.count ?? 0);
  const hasMore = rows.rows.length > pageSize;
  const visibleRows = hasMore ? rows.rows.slice(0, pageSize) : rows.rows;
  const last = visibleRows.at(-1);
  return { status: 200, body: {
    items: visibleRows.map(row => rowToDoc(row.doc)), totalCount, page, pageSize, hasMore,
    nextCursor: hasMore && last ? { sortValue: last.cursor_sort_value, id: last.id } : null,
  }};
}


interface GlobalSearchBody { query?: unknown; }
/**
 * The command palette's record search: companies, contacts and opportunities by name.
 *
 * Three statements, one per entity, each scoped by `workspace_id = $1` where `$1` is the workspace
 * the verified token belongs to - never a value from the body - so a name that only exists in
 * another workspace cannot be returned. Each statement carries its own `limit 5` and the merged
 * list is cut to 12, so the response stays one keystroke's worth of rows.
 *
 * The match is a substring on the normalised text (Arabic letters folded, digits converted, marks
 * stripped on both sides), which no index supports: PostgreSQL reads the workspace's rows and
 * filters them. That is why the cap and the two-character minimum are part of the contract rather
 * than a presentation choice. Measured at 10 ms over 20,000 companies in one workspace, so it stays
 * cheap while a workspace is small; past roughly 10,000 companies it stops being free, and the
 * lookup that would replace it - `pg_trgm` with a GIN index on `lower(search_text)` and
 * `lower(full_name)` - is a migration to add then, not now.
 */
export async function runGlobalSearch(user: AuthUser, body: GlobalSearchBody): Promise<DbApiResult> {
  const client = getPool();
  await ensureWorkspace(client, user);
  const term = typeof body.query === 'string' ? normalizeCompanyFilterText(body.query).slice(0, 100) : '';
  if (term.length < 2) return { status: 200, body: { results: [] } };
  const pattern = '%' + term + '%';
  const source = 'أإآٱىة٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
  const target = 'اااايه01234567890123456789';
  const marks = '[َ-ّْٰۖ-ۭـ]';
  const opportunitySearchExpression = "lower(regexp_replace(translate(concat_ws(' ', opportunity.title, opportunity.company_name, opportunity.stage_code), '" + source + "', '" + target + "'), '" + marks + "', '', 'g'))";
  const [companies, contacts, opportunities] = await Promise.all([
    client.query(
      `select c.id, 'company' as type, coalesce(c.name_ar, c.name_en, '') as label,
              concat_ws(' · ', nullif(c.region_label, ''), nullif(c.phone, '')) as secondary,
              c.id as company_id, c.updated_at as sort_at
         from crm.companies c
        where c.workspace_id = $1 and c.is_deleted = false
          and (lower(coalesce(c.search_text, '')) like $2
            or lower(coalesce(c.name_ar, '')) like $2
            or lower(coalesce(c.name_en, '')) like $2)
        order by c.updated_at desc nulls last, c.id desc limit 5`,
      [user.uid, pattern],
    ),
    client.query(
      `select c.id, 'contact' as type, coalesce(c.full_name, '') as label,
              concat_ws(' · ', nullif(c.job_title, ''), nullif(c.phone, ''),
                nullif(c.email, ''), coalesce(company.name_ar, company.name_en)) as secondary,
              c.company_id, c.updated_at as sort_at
         from crm.contacts c
         left join crm.companies company
           on company.id = c.company_id and company.workspace_id = c.workspace_id
          and company.is_deleted = false
        where c.workspace_id = $1 and c.is_deleted = false
          and ${contactSearchExpression()} like $2
        order by c.updated_at desc nulls last, c.id desc limit 5`,
      [user.uid, pattern],
    ),
    client.query(
      "select opportunity.id, 'opportunity' as type, " +
        "coalesce(nullif(opportunity.title, ''), nullif(opportunity.company_name, ''), '') as label, " +
        "concat_ws(' · ', nullif(opportunity.company_name, ''), nullif(opportunity.stage_code, '')) as secondary, " +
        "opportunity.company_id, opportunity.updated_at as sort_at " +
        "from crm.opportunities opportunity " +
        "where opportunity.workspace_id = $1 and opportunity.is_deleted = false and " +
        opportunitySearchExpression + " like $2 " +
        "order by opportunity.updated_at desc nulls last, opportunity.id desc limit 5",
      [user.uid, pattern],
    ),
  ]);
  const results = [...companies.rows, ...contacts.rows, ...opportunities.rows]
    .sort((a, b) => new Date(String(b.sort_at ?? 0)).getTime() - new Date(String(a.sort_at ?? 0)).getTime())
    .slice(0, 12)
    .map((row) => ({
      type: row.type,
      id: String(row.id),
      companyId: row.company_id ? String(row.company_id) : null,
      label: row.label,
      secondary: row.secondary,
    }));
  return { status: 200, body: { results } };
}

interface NotificationsBody {
  startOfToday?: unknown; endOfToday?: unknown; next7Days?: unknown;
}
async function runNotifications(user: AuthUser, body: NotificationsBody): Promise<DbApiResult> {
  const client = getPool();
  await ensureWorkspace(client, user);
  const toIso = (value: unknown, fallback: Date) => {
    const parsed = typeof value === 'string' ? new Date(value) : fallback;
    if (Number.isNaN(parsed.getTime())) throw new DbError(400, 'Invalid notification date boundary.');
    return parsed.toISOString();
  };
  const now = new Date();
  const startOfToday = toIso(body.startOfToday, new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const endOfToday = toIso(body.endOfToday, new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999));
  const next7Days = toIso(body.next7Days, new Date(new Date(endOfToday).getTime() + 7 * 86400000));
  const [summary, rows] = await Promise.all([
    client.query(
      `select
         count(*) filter (where due_at < $2)::text as overdue,
         count(*) filter (where due_at >= $2 and due_at <= $3)::text as due_today,
         count(*) filter (where due_at > $3 and due_at <= $4)::text as upcoming
       from crm.activities
      where workspace_id = $1 and is_completed = false and due_at is not null`,
      [user.uid, startOfToday, endOfToday, next7Days],
    ),
    client.query(
      `select to_jsonb(a) as doc from crm.activities a
        where a.workspace_id = $1 and a.is_completed = false
          and a.due_at is not null and a.due_at <= $2
        order by a.due_at asc, a.id desc limit 12`,
      [user.uid, next7Days],
    ),
  ]);
  const counts = summary.rows[0] ?? {};
  return { status: 200, body: {
    overdueCount: Number(counts.overdue ?? 0),
    dueTodayCount: Number(counts.due_today ?? 0),
    upcomingCount: Number(counts.upcoming ?? 0),
    items: rows.rows.map((row) => rowToDoc(row.doc as Record<string, unknown>)),
  }};
}

interface ContactsPageBody {
  page?: unknown; pageSize?: unknown; search?: unknown; langFilter?: unknown;
  whatsappOnly?: unknown; primaryOnly?: unknown; market?: unknown; place?: unknown; sortBy?: unknown; sortDir?: unknown;
  cursor?: { sortValue?: unknown; id?: unknown } | null;
}
const CONTACT_SORT_COLUMNS: Record<string, string> = {
  updatedAt: 'c.updated_at',
  fullName: 'c.full_name',
  companyName: "coalesce(company.name_ar, company.name_en, '')",
  jobTitle: "coalesce(c.job_title, '')",
};
export function contactSearchExpression(): string {
  const source = 'أإآٱىة٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
  const target = 'اااايه01234567890123456789';
  const marks = '[َ-ّْٰۖ-ۭـ]';
  return `lower(regexp_replace(translate(concat_ws(' ',
    c.full_name, c.job_title, c.phone, c.phone_e164, c.email,
    company.name_ar, company.name_en
  ), '${source}', '${target}'), '${marks}', '', 'g'))`;
}
export function buildContactsCursorPredicate(
  sortColumn: string,
  sortDirection: 'asc' | 'desc',
  sortParam: number,
  idParam: number,
  sortValue: unknown,
): string {
  if (!Object.values(CONTACT_SORT_COLUMNS).includes(sortColumn)) {
    throw new Error('Unsupported contacts cursor sort column.');
  }
  const comparison = sortDirection === 'asc' ? '>' : '<';
  if (sortValue === null || sortValue === undefined) {
    return '(' + sortColumn + ' is null and c.id ' + comparison + ' $' + idParam + ')';
  }
  return '((' + sortColumn + ' ' + comparison + ' $' + sortParam +
    ' or ' + sortColumn + ' is null) or (' + sortColumn + ' = $' + sortParam +
    ' and c.id ' + comparison + ' $' + idParam + '))';
}

export async function runContactsPage(user: AuthUser, body: ContactsPageBody): Promise<DbApiResult> {
  const client = getPool();
  await ensureWorkspace(client, user);
  const pageSize = Math.min(Math.max(Number(body.pageSize) || 25, 1), 100);
  const page = Math.min(Math.max(Number(body.page) || 1, 1), 100_000);
  const offset = (page - 1) * pageSize;
  const sortColumn = CONTACT_SORT_COLUMNS[String(body.sortBy ?? 'updatedAt')] ?? CONTACT_SORT_COLUMNS.updatedAt;
  const sortDirection = body.sortDir === 'asc' ? 'asc' : 'desc';
  const params: unknown[] = [user.uid];
  const filters = ['c.workspace_id = $1', 'c.is_deleted = false'];
  if (body.langFilter === 'ar' || body.langFilter === 'en') {
    params.push(body.langFilter);
    filters.push(`c.preferred_language = $${params.length}`);
  }
  if (body.whatsappOnly === true) filters.push('c.has_whatsapp = true');
  if (body.primaryOnly === true) filters.push('c.is_primary = true');
  // A contact is in the market and the place of its company.
  filters.push(...scopeClauses(body, 'company', (value) => '$' + params.push(value)));
  const search = typeof body.search === 'string'
    ? body.search.normalize('NFKC').trim().toLowerCase().replace(/\\s+/g, ' ').slice(0, 120)
    : '';
  const tokens = search.split(' ').filter(Boolean).slice(0, 8);
  if (tokens.length) {
    const expression = contactSearchExpression();
    for (const token of tokens) {
      params.push(token);
      const primaryParam = params.length;
      if (token.startsWith('ال') && token.length > 3) {
        params.push(token.slice(2));
        filters.push(`(${expression} like '%' || $${primaryParam} || '%' or ${expression} like '%' || $${params.length} || '%')`);
      } else {
        filters.push(`${expression} like '%' || $${primaryParam} || '%'`);
      }
    }
  }
  const whereSql = filters.join(' and ');
  const countResult = await client.query<{ count: string }>(
    `select count(*)::text as count
       from crm.contacts c
       left join crm.companies company
         on company.id = c.company_id and company.workspace_id = c.workspace_id
        and company.is_deleted = false
      where ${whereSql}`,
    params,
  );
  const cursor = body.cursor && typeof body.cursor === 'object' ? body.cursor : null;
  let cursorFilter = '';
  const pageParams: unknown[] = [...params];
  if (cursor) {
    if (typeof cursor.id !== 'string' || !cursor.id || !Object.prototype.hasOwnProperty.call(cursor, 'sortValue')) {
      throw new DbError(400, 'Invalid contacts page cursor.');
    }
    let sortParam: number;
    let idParam: number;
    if (cursor.sortValue === null || cursor.sortValue === undefined) {
      // NULL cursors only compare the stable ID. Do not leave an unused
      // positional placeholder before the next parameter (PostgreSQL rejects
      // an untyped gap such as $1 followed only by $2).
      pageParams.push(cursor.id);
      idParam = pageParams.length;
      sortParam = idParam;
    } else {
      pageParams.push(cursor.sortValue);
      sortParam = pageParams.length;
      pageParams.push(cursor.id);
      idParam = pageParams.length;
    }
    cursorFilter = ' and ' + buildContactsCursorPredicate(
      sortColumn, sortDirection, sortParam, idParam, cursor.sortValue,
    );
  }
  pageParams.push(pageSize + 1);
  const limitParam = pageParams.length;
  let offsetSql = '';
  if (!cursor && page > 1) {
    pageParams.push(offset);
    offsetSql = ' offset $' + pageParams.length;
  }
  const rows = await client.query<{ id: string; doc: Record<string, unknown>; company_name: string; cursor_sort_value: unknown }>(
    `select c.id, to_jsonb(c) as doc,
            coalesce(company.name_ar, company.name_en, '') as company_name,
            ${sortColumn} as cursor_sort_value
       from crm.contacts c
       left join crm.companies company
         on company.id = c.company_id and company.workspace_id = c.workspace_id
        and company.is_deleted = false
      where ${whereSql}${cursorFilter}
      order by ${sortColumn} ${sortDirection} nulls last, c.id ${sortDirection}
      limit $${limitParam}${offsetSql}`,
    pageParams,
  );
  const totalCount = Number(countResult.rows[0]?.count ?? 0);
  const hasMore = rows.rows.length > pageSize;
  const visibleRows = hasMore ? rows.rows.slice(0, pageSize) : rows.rows;
  const lastRow = visibleRows.at(-1);
  const nextCursor = hasMore && lastRow
    ? { sortValue: lastRow.cursor_sort_value, id: lastRow.id }
    : null;
  return {
    status: 200,
    body: {
      items: visibleRows.map((row) => ({ ...rowToDoc(row.doc), companyName: row.company_name })),
      totalCount, page, pageSize, hasMore, nextCursor,
    },
  };
}

// ---------------------------------------------------------------------------
// Competitor intelligence
//
// Every statement below is scoped by $1, the uid from the verified token. Ids arrive from the
// body and are only ever bound as parameters, never interpolated. The SQL lives in exported
// constants so the tests can assert the scoping of each statement without a database.
// ---------------------------------------------------------------------------

export const COMPETITOR_SQL = {
  overviewStatus: `select t.status, count(*)::text as count
     from crm.competitors t
    where t.workspace_id = $1 and t.is_deleted = false
    group by t.status`,
  overviewType: `select t.competitor_type, count(*)::text as count
     from crm.competitors t
    where t.workspace_id = $1 and t.is_deleted = false
    group by t.competitor_type`,
  overviewClassification: `select t.classification, count(*)::text as count
     from crm.competitors t
    where t.workspace_id = $1 and t.is_deleted = false
    group by t.classification`,
  overviewFreshness: `select
      count(*) filter (where t.last_verified_at is null)::text as never_verified,
      count(*) filter (where t.last_verified_at >= now() - interval '30 days')::text as verified_30d,
      count(*) filter (where t.last_verified_at < now() - interval '90 days')::text as stale_90d
     from crm.competitors t
    where t.workspace_id = $1 and t.is_deleted = false`,
  overviewCounts: `select
      coalesce(sum((select count(*) from crm.competitor_services s where s.workspace_id = t.workspace_id and s.competitor_id = t.id)), 0)::text as services,
      coalesce(sum((select count(*) from crm.competitor_pricing_observations o where o.workspace_id = t.workspace_id and o.competitor_id = t.id)), 0)::text as pricing_observations,
      (select count(*) from crm.evidence_sources where workspace_id = $1)::text as sources,
      coalesce(sum((select count(*) from crm.competitor_company_links l where l.workspace_id = t.workspace_id and l.competitor_id = t.id)), 0)::text as company_links
     from crm.competitors t
    where t.workspace_id = $1 and t.is_deleted = false`,
  overviewFindings: `select t.status, count(*)::text as count
     from crm.competitor_findings t
    where t.workspace_id = $1
    group by t.status`,
  overviewNeeds: `select t.severity, count(*)::text as count
     from crm.market_needs t
    where t.workspace_id = $1 and t.status = 'open'
    group by t.severity`,
  overviewRecent: `select t.id, t.display_name, t.status, t.competitor_type, t.updated_at
     from crm.competitors t
    where t.workspace_id = $1 and t.is_deleted = false
    order by t.updated_at desc, t.id desc
    limit 5`,
  detailCompetitor: `select to_jsonb(t) as doc from crm.competitors t
     where t.workspace_id = $1 and t.id = $2 and t.is_deleted = false`,
  detailServices: `select to_jsonb(t) as doc from crm.competitor_services t
     where t.workspace_id = $1 and t.competitor_id = $2
     order by t.sort_order, t.created_at`,
  detailPresence: `select to_jsonb(t) as doc from crm.competitor_market_presence t
     where t.workspace_id = $1 and t.competitor_id = $2
     order by t.observed_at desc`,
  detailDigital: `select to_jsonb(t) as doc from crm.competitor_digital_presence t
     where t.workspace_id = $1 and t.competitor_id = $2
     order by t.observed_at desc
     limit 1`,
  detailTechClaims: `select to_jsonb(t) as doc from crm.competitor_tech_claims t
     where t.workspace_id = $1 and t.competitor_id = $2
     order by t.observed_at desc`,
  detailPricing: `select to_jsonb(t) as doc from crm.competitor_pricing_observations t
     where t.workspace_id = $1 and t.competitor_id = $2
     order by t.observed_at desc
     limit 50`,
  detailReviews: `select to_jsonb(t) as doc from crm.competitor_reviews t
     where t.workspace_id = $1 and t.competitor_id = $2
     order by t.observed_at desc`,
  coverageCapabilities: `select f.key as capability,
            count(distinct s.id) filter (where (f.value->>'state') = 'yes')::text as yes_count,
            count(distinct s.id) filter (where (f.value->>'state') = 'partial')::text as partial_count,
            count(distinct s.id) filter (where (f.value->>'state') = 'no')::text as no_count,
            count(distinct s.id) filter (where coalesce(f.value->>'state', 'unknown') = 'unknown')::text as unknown_count,
            count(distinct s.id)::text as total,
            coalesce(array_agg(distinct l.source_id) filter (where l.source_id is not null
              and coalesce(f.value->>'state', 'unknown') <> 'unknown'), '{}'::text[]) as evidence_ids
       from crm.competitor_services s
       cross join lateral jsonb_each(s.capability_flags) f
       left join lateral (
         -- Evidence counts for a capability only when it supports the row that recorded the
         -- capability: a link on that service, or - for rows imported before services were linked -
         -- the very source the row was read from. A competitor's other pages are not evidence for
         -- this capability, and returning them would make a count look sourced when it is not.
         select e.source_id from crm.competitor_evidence_links e
          join crm.evidence_sources src
            on src.id = e.source_id
           and src.workspace_id = e.workspace_id
          where e.workspace_id = s.workspace_id
            and (
              -- A link that names the capability supports that capability and no other.
              (e.entity_type = 'service' and e.entity_id = s.id and e.capability_key = f.key)
              -- A link written before links carried a capability is accepted only when it is the
              -- source the row itself recorded, which is the page its flags were read from.
              or (e.capability_key is null
                  and s.source_url is not null
                  and src.url = s.source_url
                  and ((e.entity_type = 'service' and e.entity_id = s.id)
                    or (e.entity_type = 'competitor' and e.entity_id = s.competitor_id)))
            )
       ) l on true
      where s.workspace_id = $1
      group by f.key
      order by f.key`,
  detailCompanyLinks: `select t.id, t.company_id, t.relationship_type, t.confidence, t.notes,
            coalesce(c.name_ar, c.name_en, t.company_id) as company_name
     from crm.competitor_company_links t
     left join crm.companies c
       on c.id = t.company_id and c.workspace_id = t.workspace_id
    where t.workspace_id = $1 and t.competitor_id = $2
    order by t.created_at desc`,
  detailFindings: `select to_jsonb(t) as doc from crm.competitor_findings t
     where t.workspace_id = $1 and t.competitor_id = $2
     order by t.created_at desc`,
  detailEvidence: `select distinct s.id, s.url, s.title, s.source_type, s.fetched_at
     from crm.evidence_sources s
     join crm.competitor_evidence_links l
       on l.source_id = s.id and l.workspace_id = s.workspace_id
    where s.workspace_id = $1
      and l.entity_id in (
        select t.id from crm.competitor_services t where t.workspace_id = $1 and t.competitor_id = $2
        union all
        select t.id from crm.competitor_pricing_observations t where t.workspace_id = $1 and t.competitor_id = $2
        union all
        select t.id from crm.competitor_reviews t where t.workspace_id = $1 and t.competitor_id = $2
        union all
        select t.id from crm.competitor_findings t where t.workspace_id = $1 and t.competitor_id = $2
        union all
        select $2::text
      )
    order by s.url`,
  compareCompetitors: `select to_jsonb(t) as doc from crm.competitors t
     where t.workspace_id = $1 and t.is_deleted = false and t.id = any($2)`,
  compareServices: `select to_jsonb(t) as doc from crm.competitor_services t
     where t.workspace_id = $1 and t.competitor_id = any($2)
     order by t.competitor_id, t.sort_order`,
  comparePricing: `select distinct on (t.competitor_id, t.service_id)
            to_jsonb(t) as doc
     from crm.competitor_pricing_observations t
    where t.workspace_id = $1 and t.competitor_id = any($2)
    order by t.competitor_id, t.service_id, t.observed_at desc`,
  compareDigital: `select distinct on (t.competitor_id) to_jsonb(t) as doc
     from crm.competitor_digital_presence t
    where t.workspace_id = $1 and t.competitor_id = any($2)
    order by t.competitor_id, t.observed_at desc`,
  comparePresence: `select to_jsonb(t) as doc from crm.competitor_market_presence t
     where t.workspace_id = $1 and t.competitor_id = any($2)`,
  compareReviews: `select t.competitor_id,
            count(*)::text as observations,
            avg(t.rating)::text as average_rating,
            sum(t.review_count)::text as review_count
     from crm.competitor_reviews t
    where t.workspace_id = $1 and t.competitor_id = any($2)
    group by t.competitor_id`,
  insightsNeeds: `select to_jsonb(t) as doc from crm.market_needs t
     where t.workspace_id = $1
     order by case t.severity when 'high' then 0 when 'medium' then 1 else 2 end, t.created_at desc`,
  insightsPains: `select to_jsonb(t) as doc from crm.market_pains t
     where t.workspace_id = $1
     order by t.occurrences desc, t.created_at desc`,
  insightsFindings: `select to_jsonb(t) as doc from crm.competitor_findings t
     where t.workspace_id = $1
     order by case t.status when 'new' then 0 when 'reviewing' then 1 when 'approved' then 2 else 3 end,
              t.created_at desc
     limit 200`,
  insightsNeedCount: `select count(*) filter (where t.status = 'open')::text as open_needs
     from crm.market_needs t where t.workspace_id = $1`,
  insightsPainCount: `select count(*)::text as pains from crm.market_pains t where t.workspace_id = $1`,
  insightsFindingCount: `select count(*) filter (where t.status in ('new','reviewing'))::text as open_findings,
            count(*) filter (where t.status = 'converted')::text as converted_findings
     from crm.competitor_findings t where t.workspace_id = $1`,
} as const;

function countMap(rows: Array<{ [key: string]: unknown }>, key: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) out[String(row[key] ?? 'unknown')] = Number(row.count ?? 0);
  return out;
}

/**
 * One overview or insights statement narrowed to the market and the place in the header (BR-64).
 *
 * The statement is written `... where t.workspace_id = $1 ...`; the scope is added right after that,
 * with its own parameters. `competitor` narrows rows that are competitors, `byCompetitor` rows that
 * name one in `competitor_id`, and `market` rows filed under a market in `sector_id`. Competitors carry
 * no market (BR-53), so the market does not narrow them, and the place does not narrow market rows.
 */
function scopedStatement(
  sql: string,
  user: AuthUser,
  scope: { market?: unknown; place?: unknown },
  kind: 'competitor' | 'byCompetitor' | 'market',
): { text: string; values: unknown[] } {
  const values: unknown[] = [user.uid];
  const add = (value: unknown) => '$' + values.push(value);
  let extra: string[] = [];
  if (kind === 'market') extra = marketClause(scope.market, 't', add);
  else if (kind === 'competitor') extra = competitorScopeClauses(scope, 't', add);
  else {
    // Not `c`: the place clause reads crm.countries under that alias.
    const inner = competitorScopeClauses(scope, 'scoped', add);
    if (inner.length) {
      extra = [`t.competitor_id in (select scoped.id from crm.competitors scoped
         where scoped.workspace_id = $1 and scoped.is_deleted = false and ${inner.join(' and ')})`];
    }
  }
  if (!extra.length) return { text: sql, values };
  const marker = 'where t.workspace_id = $1';
  const at = sql.indexOf(marker);
  if (at < 0) throw new Error('A scoped statement needs a workspace clause on t.');
  const end = at + marker.length;
  return { text: `${sql.slice(0, end)} and ${extra.join(' and ')}${sql.slice(end)}`, values };
}

export async function runCompetitorOverview(user: AuthUser, body: { place?: unknown; market?: unknown } = {}): Promise<DbApiResult> {
  const client = getPool();
  await ensureWorkspace(client, user);
  const q = (sql: string, kind: 'competitor' | 'byCompetitor' | 'market') => {
    const statement = scopedStatement(sql, user, body, kind);
    return client.query(statement.text, statement.values);
  };
  const [status, type, classification, freshness, counts, findings, needs, recent] = await Promise.all([
    q(COMPETITOR_SQL.overviewStatus, 'competitor'),
    q(COMPETITOR_SQL.overviewType, 'competitor'),
    q(COMPETITOR_SQL.overviewClassification, 'competitor'),
    q(COMPETITOR_SQL.overviewFreshness, 'competitor'),
    q(COMPETITOR_SQL.overviewCounts, 'competitor'),
    q(COMPETITOR_SQL.overviewFindings, 'byCompetitor'),
    q(COMPETITOR_SQL.overviewNeeds, 'market'),
    q(COMPETITOR_SQL.overviewRecent, 'competitor'),
  ]);
  const byStatus = countMap(status.rows, 'status');
  const total = Object.values(byStatus).reduce((sum, value) => sum + value, 0);
  const fresh = freshness.rows[0] ?? {};
  const extra = counts.rows[0] ?? {};
  return {
    status: 200,
    body: {
      totals: {
        competitors: total,
        byStatus,
        byType: countMap(type.rows, 'competitor_type'),
        byClassification: countMap(classification.rows, 'classification'),
      },
      freshness: {
        neverVerified: Number(fresh.never_verified ?? 0),
        verifiedLast30Days: Number(fresh.verified_30d ?? 0),
        staleOver90Days: Number(fresh.stale_90d ?? 0),
      },
      records: {
        services: Number(extra.services ?? 0),
        pricingObservations: Number(extra.pricing_observations ?? 0),
        evidenceSources: Number(extra.sources ?? 0),
        companyLinks: Number(extra.company_links ?? 0),
      },
      findings: { byStatus: countMap(findings.rows, 'status') },
      openNeeds: { bySeverity: countMap(needs.rows, 'severity') },
      recentlyUpdated: recent.rows.map((row) => ({
        id: String(row.id),
        displayName: row.display_name,
        status: row.status,
        competitorType: row.competitor_type,
        updatedAt: row.updated_at,
      })),
    },
  };
}

interface CompetitorIdBody {
  id?: unknown;
}


/**
 * How many competitors actually offer each capability.
 *
 * It counts stored flags, nothing else: a capability nobody recorded is 'unknown', not 'no'.
 */
export async function runCompetitorCoverage(user: AuthUser, pool: Pool = getPool()): Promise<DbApiResult> {
  await ensureWorkspace(pool, user);
  const rows = await pool.query(COMPETITOR_SQL.coverageCapabilities, [user.uid]);
  return { status: 200, body: { capabilities: rows.rows.map(mapCoverageRow) } };
}

/**
 * One coverage row as the endpoint sends it.
 *
 * The count and the records behind it travel together. A caller that receives a count it cannot
 * trace to a source record has no way to audit the finding built from it, so `evidenceSourceIds`
 * is always present here, empty when nothing links, and the app refuses the finding in that case.
 */
export function mapCoverageRow(row: Record<string, unknown>): {
  capability: string;
  yes: number;
  partial: number;
  no: number;
  unknown: number;
  total: number;
  evidenceSourceIds: string[];
} {
  return {
    capability: String(row.capability),
    yes: Number(row.yes_count ?? 0),
    partial: Number(row.partial_count ?? 0),
    no: Number(row.no_count ?? 0),
    unknown: Number(row.unknown_count ?? 0),
    total: Number(row.total ?? 0),
    evidenceSourceIds: Array.isArray(row.evidence_ids)
      ? (row.evidence_ids as unknown[]).filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [],
  };
}

/** Arabic normalisation, applied inside SQL so the database does the matching, not the browser. */
function competitorNormalizeSql(expression: string): string {
  const source = 'أإآٱىة٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
  const target = 'اااايه01234567890123456789';
  const marks = '[َ-ّْٰۖ-ۭـ]';
  return "lower(regexp_replace(translate(coalesce(" + expression + ", ''), '" + source + "', '" + target + "'), '" + marks + "', '', 'g'))";
}

export interface CompetitorPageBody {
  filters?: { search?: unknown; status?: unknown; competitorType?: unknown; city?: unknown; place?: unknown };
  page?: unknown;
  pageSize?: unknown;
}

/**
 * One page of the competitor directory, filtered and paged in PostgreSQL.
 *
 * The search term is normalised by the same rules the client uses (أ/إ/آ → ا, ى → ي, ة → ه, marks
 * and tatweel dropped), applied in SQL, so a query never pulls the workspace's competitors into the
 * browser to filter them there.
 */
export async function runCompetitorsPage(user: AuthUser, body: CompetitorPageBody): Promise<DbApiResult> {
  const client = getPool();
  await ensureWorkspace(client, user);
  const filters = body.filters && typeof body.filters === 'object' ? body.filters : {};
  const pageSize = Math.min(Math.max(Number(body.pageSize) || 25, 1), 100);
  const page = Math.min(Math.max(Number(body.page) || 1, 1), 100_000);
  const params: unknown[] = [user.uid];
  const clauses = ['t.workspace_id = $1', 't.is_deleted = false'];
  const add = (value: unknown) => {
    params.push(value);
    return '$' + params.length;
  };

  clauses.push(...competitorScopeClauses(filters, 't', add));
  const search = typeof filters.search === 'string' ? filters.search.trim() : '';
  if (search) {
    const needle = add(
      search
        .normalize('NFKC')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ة/g, 'ه')
        .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
        .toLowerCase(),
    );
    clauses.push(
      "(" + competitorNormalizeSql("t.display_name") + " like '%' || " + needle + " || '%'" +
        " or " + competitorNormalizeSql("t.name_ar") + " like '%' || " + needle + " || '%'" +
        " or " + competitorNormalizeSql("t.name_en") + " like '%' || " + needle + " || '%'" +
        " or " + competitorNormalizeSql("t.search_text") + " like '%' || " + needle + " || '%'" +
        " or " + competitorNormalizeSql("t.city") + " like '%' || " + needle + " || '%')",
    );
  }
  const status = typeof filters.status === 'string' ? filters.status : '';
  if (status && status !== 'all') clauses.push('t.status = ' + add(status));
  const type = typeof filters.competitorType === 'string' ? filters.competitorType : '';
  if (type && type !== 'all') clauses.push('t.competitor_type = ' + add(type));
  const city = typeof filters.city === 'string' ? filters.city.trim() : '';
  if (city) {
    clauses.push(competitorNormalizeSql('t.city') + ' = ' + competitorNormalizeSql(add(city)));
  }

  const where = clauses.join(' and ');
  const counted = await client.query(
    'select count(*)::text as total from crm.competitors t where ' + where,
    params,
  );
  const pageParams = params.concat([pageSize, (page - 1) * pageSize]);
  const rows = await client.query(
    'select to_jsonb(t) as doc from crm.competitors t where ' + where +
      ' order by t.updated_at desc, t.id desc limit $' + (params.length + 1) + ' offset $' + (params.length + 2),
    pageParams,
  );
  const total = Number(counted.rows[0]?.total ?? 0);
  return {
    status: 200,
    body: {
      items: rows.rows.map((row: { doc: Record<string, unknown> }) => rowToDoc(row.doc)),
      totalCount: total,
      page,
      pageSize,
      hasMore: page * pageSize < total,
    },
  };
}

async function runCompetitorDetail(user: AuthUser, body: CompetitorIdBody): Promise<DbApiResult> {
  const client = getPool();
  await ensureWorkspace(client, user);
  const id = String(body.id ?? '');
  if (!id) throw new DbError(400, 'A competitor id is required');

  const first = await client.query(COMPETITOR_SQL.detailCompetitor, [user.uid, id]);
  const row = first.rows[0];
  if (!row) return { status: 404, body: { error: 'Competitor not found in this workspace' } };

  const params = [user.uid, id];
  const [services, presence, digital, claims, pricing, reviews, links, findings, evidence, markets] =
    await Promise.all([
      client.query(COMPETITOR_SQL.detailServices, params),
      client.query(COMPETITOR_SQL.detailPresence, params),
      client.query(COMPETITOR_SQL.detailDigital, params),
      client.query(COMPETITOR_SQL.detailTechClaims, params),
      client.query(COMPETITOR_SQL.detailPricing, params),
      client.query(COMPETITOR_SQL.detailReviews, params),
      client.query(COMPETITOR_SQL.detailCompanyLinks, params),
      client.query(COMPETITOR_SQL.detailFindings, params),
      client.query(COMPETITOR_SQL.detailEvidence, params),
      competitorMarkets(user.uid, id),
    ]);

  const docs = (result: { rows: Array<{ doc: Record<string, unknown> }> }) =>
    result.rows.map((item) => rowToDoc(item.doc));

  return {
    status: 200,
    body: {
      competitor: rowToDoc(row.doc as Record<string, unknown>),
      services: docs(services),
      marketPresence: docs(presence),
      markets,
      digitalPresence: docs(digital)[0] ?? null,
      techClaims: docs(claims),
      pricingObservations: docs(pricing),
      reviews: docs(reviews),
      companyLinks: links.rows.map((item) => ({
        id: String(item.id),
        companyId: String(item.company_id),
        companyName: item.company_name,
        relationshipType: item.relationship_type,
        confidence: item.confidence,
        notes: item.notes,
      })),
      findings: docs(findings),
      evidence: evidence.rows.map((item) => ({
        id: String(item.id),
        url: item.url,
        title: item.title,
        sourceType: item.source_type,
        fetchedAt: item.fetched_at,
      })),
    },
  };
}

interface CompetitorCompareBody {
  ids?: unknown;
}

async function runCompetitorCompare(user: AuthUser, body: CompetitorCompareBody): Promise<DbApiResult> {
  const client = getPool();
  await ensureWorkspace(client, user);
  const ids = Array.isArray(body.ids) ? body.ids.map((value) => String(value)).filter(Boolean) : [];
  if (ids.length < 2) throw new DbError(400, 'Comparing needs at least two competitor ids');
  if (ids.length > 4) throw new DbError(400, 'Comparing at most four competitors at a time');

  const params = [user.uid, ids];
  const [competitors, services, pricing, digital, presence, reviews] = await Promise.all([
    client.query(COMPETITOR_SQL.compareCompetitors, params),
    client.query(COMPETITOR_SQL.compareServices, params),
    client.query(COMPETITOR_SQL.comparePricing, params),
    client.query(COMPETITOR_SQL.compareDigital, params),
    client.query(COMPETITOR_SQL.comparePresence, params),
    client.query(COMPETITOR_SQL.compareReviews, params),
  ]);

  const docs = (result: { rows: Array<{ doc: Record<string, unknown> }> }) =>
    result.rows.map((item) => rowToDoc(item.doc));

  const flat = (result: { rows: Array<{ doc: Record<string, unknown> }> }) =>
    result.rows.map((item) => rowToDoc(item.doc).data as Record<string, unknown>);

  const columns = docs(competitors).map((entry) => {
    const id = entry.id;
    const data = entry.data as Record<string, unknown>;
    const ownServices = flat(services).filter((service) => service.competitorId === id);
    const ownPricing = flat(pricing).filter((item) => item.competitorId === id);
    const ownDigital = flat(digital).find((item) => item.competitorId === id) ?? null;
    const ownPresence = flat(presence).filter((item) => item.competitorId === id);
    const ownReviews = reviews.rows.find((item) => String(item.competitor_id) === id) ?? null;
    const missing: string[] = [];
    if (!ownServices.length) missing.push('services');
    if (!ownPricing.length) missing.push('pricing');
    if (!ownDigital) missing.push('digitalPresence');
    if (!ownPresence.length) missing.push('marketPresence');
    if (!ownReviews) missing.push('reviews');
    return {
      id,
      name: data.displayName ?? data.nameAr ?? data.nameEn ?? id,
      competitorType: data.competitorType ?? null,
      classification: data.classification ?? null,
      status: data.status ?? null,
      services: ownServices.map((service) => service.nameAr || service.nameEn || service.category || ''),
      capabilities: ownServices.reduce<Record<string, unknown>>(
        (acc, service) => ({ ...acc, ...(service.capabilityFlags as Record<string, unknown> | undefined) }),
        {},
      ),
      markets: ownPresence.map((item) => item.regionLabel ?? item.cityId ?? item.governorateId ?? ''),
      pricing: ownPricing.map((item) => ({
        serviceId: item.serviceId ?? null,
        pricingModel: item.pricingModel ?? null,
        amountMin: item.amountMin ?? null,
        amountMax: item.amountMax ?? null,
        currency: item.currency ?? null,
        billingPeriod: item.billingPeriod ?? null,
        rawText: item.rawText ?? null,
        observedAt: item.observedAt ?? null,
        verificationStatus: item.verificationStatus ?? null,
      })),
      digitalPresence: ownDigital,
      reviews: ownReviews
        ? {
            observations: Number(ownReviews.observations ?? 0),
            averageRating: ownReviews.average_rating === null ? null : Number(ownReviews.average_rating),
            reviewCount: ownReviews.review_count === null ? null : Number(ownReviews.review_count),
          }
        : null,
      missing,
    };
  });

  return { status: 200, body: { columns } };
}

export async function runMarketInsights(user: AuthUser, body: { place?: unknown; market?: unknown } = {}): Promise<DbApiResult> {
  const client = getPool();
  await ensureWorkspace(client, user);
  const q = (sql: string, kind: 'byCompetitor' | 'market') => {
    const statement = scopedStatement(sql, user, body, kind);
    return client.query(statement.text, statement.values);
  };
  const [needs, pains, findings, needCount, painCount, findingCount] = await Promise.all([
    q(COMPETITOR_SQL.insightsNeeds, 'market'),
    q(COMPETITOR_SQL.insightsPains, 'market'),
    q(COMPETITOR_SQL.insightsFindings, 'byCompetitor'),
    q(COMPETITOR_SQL.insightsNeedCount, 'market'),
    q(COMPETITOR_SQL.insightsPainCount, 'market'),
    q(COMPETITOR_SQL.insightsFindingCount, 'byCompetitor'),
  ]);
  const coverage = { rows: [{ ...needCount.rows[0], ...painCount.rows[0], ...findingCount.rows[0] }] };
  const docs = (result: { rows: Array<{ doc: Record<string, unknown> }> }) =>
    result.rows.map((item) => rowToDoc(item.doc));
  const totals = coverage.rows[0] ?? {};
  return {
    status: 200,
    body: {
      needs: docs(needs),
      pains: docs(pains),
      findings: docs(findings),
      coverage: {
        openNeeds: Number(totals.open_needs ?? 0),
        pains: Number(totals.pains ?? 0),
        openFindings: Number(totals.open_findings ?? 0),
        convertedFindings: Number(totals.converted_findings ?? 0),
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * The database's own words, as one line a log query can match on.
 *
 * Postgres puts the statement's code, severity and the exact schema, table and constraint in the
 * error object, and every one of those fields was being thrown away: the error went to the log as
 * an object, and what survives that is the stack. A 500 whose cause is a constraint nobody can name
 * costs a debugging cycle every time.
 */
/**
 * Postgres puts the failing row's values in some of these fields. A unique violation reads
 * `Key (email)=(someone@example.com) already exists.`, and `internalQuery` is the server-side
 * statement, which can carry literals. Structured logs must not carry personal data
 * (`docs/security/data-lifecycle-register.md`), so the identifiers stay and the values go: the
 * column name is what names the constraint, the value is somebody's email address.
 */
function redactValues(text: string): string {
  // Every parenthesised group and every quoted string, not only the `(column)=(value)` shape: a hint
  // repeats the value without the column in front of it, and a message quotes identifiers and
  // literals alike. What names the failure is in `schema`, `table`, `column` and `constraint`, which
  // are separate fields and stay.
  return text
    .replace(/\([^)]*\)/g, '(redacted)')
    .replace(/"[^"]*"/g, '"..."')
    .replace(/\b(password|passwd|secret|token|apikey|api_key|authorization)\s*=\s*\S+/gi, '$1=redacted');
}

function dbErrorFields(error: unknown): Record<string, unknown> {
  // `String(error)` is the message with the detail spliced in, so it goes through the same filter
  // as every other field: it was the one string here that reached the log unfiltered.
  const fields: Record<string, unknown> = { error: redactValues(String(error)) };
  if (error instanceof Error) {
    fields.name = error.name;
    fields.message = redactValues(error.message);
  }
  if (error && typeof error === 'object') {
    for (const key of [
      'code',
      'severity',
      'detail',
      'hint',
      'schema',
      'table',
      'column',
      'constraint',
      'routine',
      'position',
    ]) {
      const value = (error as Record<string, unknown>)[key];
      if (value === undefined || value === null || value === '') continue;
      fields[key] = typeof value === 'string' ? redactValues(value) : value;
    }
    // `internalQuery` is deliberately absent: it is the statement text, and it can hold the values
    // this function exists to keep out of the log.
  }
  return fields;
}

/**
 * The only way a database error reaches the log: one line, redacted, with the head of the stack.
 *
 * It used to be two calls - a redacted line and then the raw error object - and the second one
 * serialises `message`, `detail` and `hint` straight past the redaction. A stack is not personal
 * data, so its first frames come along; the error object itself never does.
 */
export function logDbError(context: string, error: unknown): void {
  const stack = error instanceof Error && error.stack
    ? error.stack.split('\n').slice(1, 6).map((line) => line.trim())
    : undefined;
  console.error(`db api error ${context} ${JSON.stringify({ ...dbErrorFields(error), stack })}`);
}

export function safeDbApiError(action: string, error: unknown): DbApiResult {
  logDbError(action, error);
  return {
    status: 500,
    // A code the screen translates, and an English sentence only for the log. The owner must never be
    // shown a provider or framework message: he gets a sentence in his own words.
    body: { code: 'unexpected', error: 'An unexpected error occurred. Please try again later.' },
  };
}

/** Only called by the public GET route; never includes editor identity or audit data. */
export async function handlePublicWebsitePricing(): Promise<DbApiResult> {
  try {
    const [plans, addons] = await Promise.all([publicWebsitePricing(getPool()), listWebsiteAddons(getPool())]);
    return plans.status === 200 ? { status: 200, body: { ...(plans.body as object), addons } } : plans;
  } catch (error) {
    logDbError('website-pricing', error);
    return { status: 503, body: { code: 'unavailable', error: 'Website pricing is temporarily unavailable.' } };
  }
}

export async function handleDbAction(
  action: string,
  body: unknown,
  headers: Record<string, string | string[] | undefined>,
): Promise<DbApiResult> {
  // A client holding a proposal link has no account. The link is the credential, so these two
  // actions are answered before a session is asked for, and they never see one.
  if (PUBLIC_PROPOSAL_ACTIONS.has(action)) {
    try {
      return await handlePublicProposalAction(action, body);
    } catch (error) {
      return safeDbApiError(action, error);
    }
  }
  let auth: DbApiResult | AuthUser;
  let tokenId: string | null = null;
  const apiToken = isTokenHeader(headers);
  if (apiToken) {
    // An API token acts as its workspace, limited to the actions and scopes in tokenAuth.ts.
    try {
      const decision = await authorizeToken(getPool(), apiToken, action, body);
      if (!decision.ok) return decision.result;
      tokenId = decision.identity.tokenId;
      auth = { uid: decision.identity.workspaceId, email: null, emailVerified: true };
    } catch (err) {
      return safeDbApiError(action, err);
    }
  } else {
    auth = await authenticate(headers);
  }
  if ('status' in auth) return auth;

  // Expensive actions are limited per workspace before any handler runs. A limiter store that
  // cannot answer fails closed, exactly like the email and Sheets callers.
  const rateLimit = DB_ACTION_RATE_LIMITS[action];
  if (rateLimit) {
    let allowed: boolean;
    try {
      // The limiter row carries a foreign key to the tenant root (migration 0031), so the tenant
      // row has to exist before the first limit call. The email and Sheets callers do the same;
      // without it a caller whose workspace row is not there yet gets a 23503 that this catch
      // would report as an outage instead of serving the request.
      await ensureWorkspaceFor(auth);
      allowed = await consumeApiRateLimit(auth.uid, action as RateLimitAction, rateLimit.max, rateLimit.windowSeconds);
    } catch (err) {
      // This logged `err.name` and nothing else, so a check constraint refusing the action name
      // (23514 on api_rate_limits_action_check) read exactly like a store that was down - and the
      // screen answered 503 for every upload until someone read the constraint by hand. The code and
      // the constraint are the two fields that tell those apart, so the line goes through the same
      // redacted formatter as every other database error.
      logDbError(`rate-limit ${action}`, err);
      return { status: 503, body: { code: 'unavailable', error: 'The service is temporarily unavailable. Please try again later.' } };
    }
    if (!allowed) {
      return {
        status: 429,
        body: { code: 'rate_limited', error: 'Too many requests. Please try again later.', retryAfterSeconds: rateLimit.windowSeconds },
      };
    }
  }

  const payload = (body ?? {}) as Record<string, unknown>;
  try {
    switch (action) {
      case 'website-pricing-public':
        return { status: 405, body: { error: 'Use GET.' } };
      // Answered above, before authentication. Listed here so the contract names them.
      case 'proposal-link-open':
      case 'proposal-link-decide':
        return await handlePublicProposalAction(action, body);
      case 'workflow-template-list':
      case 'workflow-validation-template':
      case 'workflow-template-create':
      case 'workflow-template-revise':
      case 'workflow-template-publish':
      case 'workflow-start':
      case 'workflow-instance-page':
      case 'workflow-instance-get':
      case 'workflow-transition':
      case 'workflow-complete':
      case 'workflow-approval-request':
      case 'workflow-approval-decide':
      case 'workflow-control':
      case 'workflow-assignment-set':
      case 'workflow-reopen':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        await ensureWorkspace(getDbPool(), auth);
        return await handleWorkflowAction(getPool(), auth.uid, action, payload);
      case 'website-addons-admin':
        return await websiteAddonsAdmin(getPool, auth, tokenId, 'read', payload);
      case 'website-addons-save':
        return await websiteAddonsAdmin(getPool, auth, tokenId, 'save', payload);
      case 'website-addons-history':
        return await websiteAddonsAdmin(getPool, auth, tokenId, 'history', payload);
      case 'website-pricing-access':
        return await websitePricingAdmin(getPool, auth, tokenId, 'access', payload);
      case 'website-pricing-admin':
        return await websitePricingAdmin(getPool, auth, tokenId, 'read', payload);
      case 'website-pricing-save':
        return await websitePricingAdmin(getPool, auth, tokenId, 'save', payload);
      case 'website-pricing-history':
        return await websitePricingAdmin(getPool, auth, tokenId, 'history', payload);
      case 'chatbot-list':
      case 'chatbot-whatsapp-connect':
      case 'chatbot-telegram-connect':
      case 'chatbot-meta-link':
      case 'chatbot-save':
      case 'chatbot-details':
      case 'chatbot-answer-save':
      case 'chatbot-answer-delete':
      case 'chatbot-test':
      case 'chatbot-thread':
      case 'chatbot-resume':
      case 'chatbot-staff-send':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        if (action === 'chatbot-save' || action === 'chatbot-whatsapp-connect' || action === 'chatbot-telegram-connect') await ensureWorkspace(getDbPool(), auth);
        return await handleChatbotAction(auth, action, payload);
      case 'assistant-propose':
        return tokenId
          ? await proposeViaToken(auth, payload, tokenId)
          : { status: 403, body: { error: 'Proposals are submitted with an API token.' } };
      case 'query':
        return await runQuery(auth, payload as QueryBody);
      case 'contacts-page':
        return await runContactsPage(auth, payload as ContactsPageBody);
      case 'companies-page':
        return await runCompaniesPage(auth, payload as CompaniesPageBody);
      case 'get':
        return await runGet(auth, payload as QueryBody & { id?: unknown });
      case 'count':
        return await runCount(auth, payload as QueryBody);
      case 'write':
        return await runWrite(auth, payload as { ops?: WriteOp[] });
      case 'board':
        return await runBoard(auth, payload as { market?: unknown; place?: unknown });
      case 'activities-list':
        return await runActivitiesList(auth, payload as ActivitiesListBody);
      case 'dashboard':
        return await runDashboard(auth, payload as DashboardBody);
      case 'reference-data':
        return await runReferenceData(auth);
      case 'global-search':
        return await runGlobalSearch(auth, payload as GlobalSearchBody);
      case 'notifications':
        return await runNotifications(auth, payload as NotificationsBody);
      case 'competitor-overview':
        return await runCompetitorOverview(auth, (payload ?? {}) as { place?: unknown; market?: unknown });
      case 'competitors-page':
        return await runCompetitorsPage(auth, payload as CompetitorPageBody);
      case 'competitor-detail':
        return await runCompetitorDetail(auth, payload as CompetitorIdBody);
      case 'competitor-capability-coverage':
        return await runCompetitorCoverage(auth);
      case 'competitor-compare':
        return await runCompetitorCompare(auth, payload as CompetitorCompareBody);
      case 'competitor-markets-set':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await competitorMarketsSet(auth, payload);
      case 'market-insights':
        return await runMarketInsights(auth, (payload ?? {}) as { place?: unknown; market?: unknown });
      // The in-app assistant. The key is sealed server-side and never returned; the tool registry
      // in _lib/assistantTools.ts has no apply permission, so nothing here writes business data.
      case 'assistant-models':
        return await getAssistantModels(auth, payload);
      case 'assistant-settings':
        return await getAssistantSettings(auth);
      case 'assistant-provider-test':
        return await testAssistantProvider(auth, payload);
      case 'assistant-provider-save':
        return await saveAssistantProvider(auth, payload);
      case 'assistant-provider-options':
        return await setProviderOptions(auth, payload);
      case 'assistant-provider-delete':
        return await deleteAssistantProvider(auth, payload);
      case 'assistant-provider-models':
        return await refreshProviderModels(auth, payload);
      case 'assistant-provider-retest':
        return await retestAssistantProvider(auth, payload);
      case 'assistant-provider-probe':
        return await probeAssistantProvider(auth, payload);
      case 'assistant-settings-update':
        return await updateAssistantSettings(auth, payload);
      case 'assistant-chat':
        return await runAssistantChat(auth, payload);
      case 'assistant-proposals':
        return await listProposals(auth, payload);
      case 'assistant-proposal-decide':
        return await decideProposal(auth, payload);
      case 'assistant-proposal-apply':
        return await applyProposal(auth, payload);
      case 'comms-ingest':
        return await ingestComms(auth, payload);
      case 'comms-queue':
        return await pullCommsQueue(auth, payload);
      case 'comms-results':
        return await recordCommsResults(auth, payload);
      case 'comms-timeline':
        return await readCommsTimeline(auth, payload);
      case 'automation-monitor':
        return await readAutomationMonitor(auth);
      case 'comms-monitor':
        return await readCommsMonitor(auth, payload);
      case 'comms-log':
        return await logComms(auth, payload);
      case 'campaign-signals':
        return await campaignSignals(auth, payload);
      case 'icp-profiles':
        return await listIcpProfiles(auth);
      case 'icp-profile-save':
        return await saveIcpProfile(auth, payload);
      case 'icp-profile-delete':
        return await deleteIcpProfile(auth, payload);
      case 'campaign-save':
        return await saveCampaign(auth, payload);
      case 'campaigns':
        return await listCampaigns(auth, payload);
      case 'campaign-get':
        return await getCampaign(auth, payload);
      case 'campaign-approve':
        return await approveCampaign(auth, payload);
      case 'offer-sources':
        return await offerSources(auth);
      // WhatsApp templates: what Meta approved, what it refused, and what is still waiting. Read
      // only; a template is created at Meta, never here.
      case 'templates-list':
        return await listTemplates(auth);
      case 'templates-sync':
        return await syncTemplates(auth);
      case 'prospects-overview':
        return await prospectsOverview(auth, payload);
      case 'prospects-coverage':
        return await prospectsCoverage(auth, payload);
      case 'prospects-list':
        return await prospectsList(auth, payload);
      case 'company-card':
        return await companyCard(auth, payload);
      case 'record-card':
        return await recordCard(auth, payload);
      case 'followups-list':
        return await followupsList(auth, payload);
      case 'followup-restart':
        return await followupRestart(auth, payload);
      case 'prospect-stage':
        return await prospectSetStage(auth, payload);
      // Channel sync: the listing calendars a property reads, and the feed it publishes back.
      case 'channel-feeds':
        return await channelFeedsOverview(auth);
      case 'channel-feed-add':
        return await channelFeedAdd(auth, payload);
      case 'channel-feed-remove':
        return await channelFeedRemove(auth, payload);
      case 'channel-feed-rotate':
        return await channelFeedRotate(auth, payload);
      case 'channel-feed-sync':
        return await channelFeedSync(auth, payload);
      // Work matching: the skill profile, and the posts he pasted scored against it.
      case 'work-matching':
        return await workMatchingOverview(auth);
      case 'work-post-add':
        return await workPostAdd(auth, payload);
      case 'work-post-status':
        return await workPostStatus(auth, payload);
      case 'work-post-remove':
        return await workPostRemove(auth, payload);
      case 'work-profile-save':
        return await workProfileSave(auth, payload);
      case 'jobs':
        return await listJobs(auth);
      case 'job-get':
        return await getJob(auth, payload);
      case 'job-create':
        return await createExtractionJob(auth, payload);
      case 'job-step':
        return await runJobStep(auth, payload);
      case 'job-stop':
        return await stopJob(auth, payload);
      case 'assistant-enrich-company':
        return await enrichCompanyFromWebsite(auth, payload);
      case 'assistant-skills':
        return await listSkills(auth);
      case 'assistant-skill-get':
        return await getSkill(auth, payload);
      case 'assistant-skill-save':
        return await saveSkill(auth, payload);
      case 'assistant-skill-enable':
        return await setSkillEnabled(auth, payload);
      case 'assistant-skill-delete':
        return await deleteSkill(auth, payload);
      case 'assistant-skill-import':
        return await importSkill(auth, payload);
      case 'assistant-eval-start':
        return await evalStart(auth, payload);
      case 'assistant-eval-step':
        return await evalStep(auth, payload);
      case 'assistant-eval-history':
        return await evalHistory(auth, payload);
      case 'api-tokens':
        return await listApiTokens(auth);
      case 'api-token-mint':
        return await mintApiToken(auth, payload);
      case 'api-token-revoke':
        return await revokeApiToken(auth, payload);
      // Social media service (db/migrations/0011). One account, a month of content, the owner's
      // approval, then what goes out and what comes back. No action here spends money.
      case 'social-accounts':
        return await listSocialAccounts(auth);
      case 'social-account-save':
        return await saveSocialAccount(auth, payload);
      case 'social-account-connect':
        return await connectSocialAccount(auth, payload);
      case 'social-account-disconnect':
        return await disconnectSocialAccount(auth, payload);
      case 'social-oauth-start':
        await ensureWorkspace(getPool(), auth);
        return await oauthStart(auth, payload);
      case 'social-oauth-complete':
        return tokenId
          ? { status: 403, body: { error: 'The Meta callback is a browser redirect, not an API call.' } }
          : await completeSocialOAuth(
              typeof payload.state === 'string' ? payload.state : '',
              typeof payload.code === 'string' ? payload.code : '',
              fetch,
              auth.uid,
            );
      case 'social-calendars':
        return await listCalendars(auth, payload);
      case 'social-calendar-get':
        return await getCalendar(auth, payload);
      case 'social-calendar-create':
        return await createCalendar(auth, payload);
      case 'social-generate-step':
        return await generateStep(auth, payload);
      case 'social-post-update':
        return await updatePost(auth, payload);
      case 'social-post-approve':
        return await approvePosts(auth, payload);
      case 'social-post-reject':
        return await rejectPost(auth, payload);
      case 'social-post-schedule':
        return await schedulePost(auth, payload);
      case 'social-publish':
        return await publishPost(auth, payload);
      case 'social-tick':
        return await tick(auth, payload);
      case 'social-replies':
        return await listReplies(auth, payload);
      case 'social-replies-sync':
        return await syncReplies(auth, payload);
      case 'social-reply-draft':
        return await draftReply(auth, payload);
      case 'social-reply-save':
        return await saveReplyDraft(auth, payload);
      case 'social-reply-send':
        return await sendReply(auth, payload);
      case 'social-reply-ignore':
        return await ignoreReply(auth, payload);
      case 'social-metrics-sync':
        return await syncMetrics(auth, payload);
      case 'social-ads-sync':
        return await syncAds(auth, payload);
      case 'social-report':
        return await monthlyReport(auth, payload);
      case 'social-market':
        return await marketLibrary();
      case 'ideas-page':
        return await ideasPage(auth, payload);
      case 'idea-get':
        return await ideaGet(auth, payload);
      case 'idea-save':
        return await ideaSave(auth, payload);
      case 'idea-transition':
        return await ideaTransition(auth, payload);
      case 'idea-convert':
        return await ideaConvert(auth, payload);
      // Idea evaluation, its audit history and its attachments. Each mutating action writes its own
      // audit row in the same statement; none of them is open to an API token, because an Idea scope
      // is a security contract this repository has not defined (docs/domain/idea-aggregate.md §6).
      case 'idea-evaluate':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await ideaEvaluate(auth, payload);
      case 'audit-history':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await auditHistoryPage(auth, payload);
      case 'attachments-page':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await attachmentsPage(auth, payload);
      case 'attachment-upload':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await attachmentUpload(auth, payload);
      // Solution Studio (Application 03): the brief, its requirements and its risks.
      case 'solution-briefs-page':
        return await solutionBriefsPage(auth, payload);
      case 'solution-brief-get':
        return await solutionBriefGet(auth, payload);
      case 'solution-brief-save':
        return await solutionBriefSave(auth, payload);
      case 'solution-requirement-save':
        return await solutionRequirementSave(auth, payload);
      case 'solution-requirement-update':
        return await solutionRequirementUpdate(auth, payload);
      case 'solution-requirement-delete':
        return await solutionRequirementDelete(auth, payload);
      case 'solution-risk-save':
        return await solutionRiskSave(auth, payload);
      case 'solution-risk-update':
        return await solutionRiskUpdate(auth, payload);
      case 'solution-risk-delete':
        return await solutionRiskDelete(auth, payload);
      // Market Research (Application 02): the research project, from question to conclusion.
      case 'research-projects-page':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await researchProjectsPage(auth, payload);
      case 'research-brief':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await researchBrief(auth, payload);
      case 'market-systems-map':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await marketSystemsMap(auth, payload);
      case 'hospitality-systems-add':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await hospitalitySystemsAdd(auth, payload);
      case 'company-pains-get':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await companyPainsGet(auth, payload);
      case 'company-business-profile-get':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await companyBusinessProfileGet(auth, payload);
      case 'company-business-profile-save':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await companyBusinessProfileSave(auth, payload);
      case 'company-business-coverage':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await companyBusinessCoverage(auth, payload);
      case 'website-check':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await websiteCheckAction(auth, payload, { query: (text, values) => getPool().query(text, values) });
      case 'company-pain-set':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await companyPainSet(auth, payload);
      case 'pain-idea':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await painIdea(auth, payload);
      case 'market-pricing-map':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await marketPricingMap(auth, payload);
      case 'price-package-save':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await pricePackageSave(auth, payload);
      case 'price-promotion-save':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await pricePromotionSave(auth, payload);
      case 'research-project-get':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await researchProjectGet(auth, payload);
      case 'research-project-save':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await researchProjectSave(auth, payload);
      case 'research-project-transition':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await researchProjectTransition(auth, payload);
      case 'research-item-save':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await researchItemSave(auth, payload);
      case 'research-item-delete':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await researchItemDelete(auth, payload);
      case 'research-finding-save':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await researchFindingSave(auth, payload);
      case 'research-finding-delete':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await researchFindingDelete(auth, payload);
      case 'research-validation-save':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await researchValidationSave(auth, payload);
      // Delivery & Success (Application 06): the project, its milestones and its deliverables.
      case 'delivery-projects-page':
        return await deliveryProjectsPage(auth, payload);
      case 'delivery-project-get':
        return await deliveryProjectGet(auth, payload);
      case 'delivery-project-save':
        return await deliveryProjectSave(auth, payload);
      case 'delivery-milestone-save':
        return await deliveryMilestoneSave(auth, payload);
      case 'delivery-deliverable-save':
        return await deliveryDeliverableSave(auth, payload);
      case 'delivery-project-link':
        return await deliveryProjectLink(auth, payload);
      case 'delivery-project-expansion-link':
        return await deliveryExpansionLink(auth, payload);
      case 'delivery-checklist-page':
        return await deliveryChecklistPage(auth, payload);
      case 'delivery-checklist-save':
        return await deliveryChecklistSave(auth, payload);
      case 'delivery-onboarding-start':
        return await deliveryOnboardingStart(auth, payload);
      case 'market-performance':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await marketPerformanceReport(auth, payload);
      // Commercial Hub (Application 04): the proposal, from draft to decision.
      case 'commercial-proposals':
      case 'commercial-proposal-get':
      case 'commercial-proposal-save':
      case 'commercial-proposal-issue':
      case 'commercial-proposal-decide':
      case 'commercial-proposal-revise':
      case 'commercial-proposal-link-create':
      case 'commercial-proposal-link-revoke':
      case 'commercial-templates':
      case 'commercial-template-save':
      case 'commercial-template-delete':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        if (action === 'commercial-proposal-save' || action === 'commercial-template-save') await ensureWorkspaceFor(auth);
        return await handleCommercialProposalAction(auth, action, payload);
      // Market Research (Application 02): the evidence library over 0001 and 0038.
      case 'evidence-library-page':
        return await evidenceLibraryPage(auth, payload);
      case 'evidence-source-save':
        return await evidenceSourceSave(auth, payload);
      case 'evidence-link-save':
        return await evidenceLinkSave(auth, payload);
      case 'evidence-link-delete':
        return await evidenceLinkDelete(auth, payload);
      case 'page-changes':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await pageChanges(auth);
      case 'page-change-review':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await pageChangeReview(auth, payload);
      case 'web-search-run':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await webSearchRun(auth, payload);
      case 'web-search-results':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await webSearchResults(auth, payload);
      case 'web-search-decide':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await webSearchDecide(auth, payload);
      // Solution Studio (Application 03): the proposal a brief produced, from 0045.
      case 'solution-brief-provenance':
        return await solutionBriefProvenance(auth, payload);
      case 'solution-brief-link-proposal':
        return await solutionBriefLinkProposal(auth, payload);
      case 'research-brief-links':
        if (tokenId) return { status: 403, body: { code: 'forbidden', error: 'Use a signed-in CRM session.' } };
        return await researchBriefLinks(auth, payload);
      // ---------------------------------------------------------------------------------------
      // Solution Studio: features and the delivery blueprint (migration 0047). Appended by the
      // feature/blueprint lane so a rebase of the switch is an append rather than a merge. These
      // seven actions are: solution-features-page, solution-feature-save, solution-feature-delete,
      // solution-blueprint-get, solution-blueprint-save, solution-blueprint-step-save and
      // solution-blueprint-step-delete.
      // ---------------------------------------------------------------------------------------
      case 'solution-features-page':
        return await solutionFeaturesPage(auth, payload);
      case 'solution-feature-save':
        return await solutionFeatureSave(auth, payload);
      case 'solution-feature-delete':
        return await solutionFeatureDelete(auth, payload);
      case 'solution-blueprint-get':
        return await solutionBlueprintGet(auth, payload);
      case 'solution-blueprint-save':
        return await solutionBlueprintSave(auth, payload);
      case 'solution-blueprint-step-save':
        return await solutionBlueprintStepSave(auth, payload);
      case 'solution-blueprint-step-delete':
        return await solutionBlueprintStepDelete(auth, payload);
      default:
        return { status: 404, body: { error: `Unknown action: ${action}` } };
    }
  } catch (err) {
    if (err instanceof DbError) {
      return { status: err.status, body: err.code ? { error: err.message, code: err.code } : { error: err.message } };
    }
    return safeDbApiError(action, err);
  }
}
