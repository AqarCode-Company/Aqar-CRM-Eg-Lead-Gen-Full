/**
 * The CRM's PostgreSQL data API.
 *
 * The browser cannot hold a database connection, so every read and write goes
 * through this module. It is mounted twice: by the Express server (server.ts,
 * used by `npm run dev` and any node host) and by the Vercel function
 * (api/db/[...action].ts), so there is one implementation.
 *
 * Every request must carry a Firebase Auth ID token. The token is verified with
 * Google on each call (cached for a few minutes). Verified email is required
 * (fail-closed). Every statement is scoped to that user's workspace, so one
 * user can never read or write another's rows.
 *
 * The client speaks the same shape the app used against Firestore (collection,
 * document id, where/orderBy/limit/startAfter), which keeps the service layer
 * unchanged. Field names are camelCase in JSON and snake_case in SQL; ids stay
 * text so links, reference-data ids and governorate grouping survive the move.
 */
import { Pool, type PoolClient } from 'pg';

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
};

const MAX_LIMIT = 5000;

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------

let pool: Pool | null = null;

function getPool(): Pool {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set');
  }
  pool = new Pool({
    connectionString,
    max: 4,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: connectionString.includes('sslmode=disable') ? undefined : { rejectUnauthorized: false },
  });
  return pool;
}

export async function closeDbPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

interface AuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

const tokenCache = new Map<string, { user: AuthUser; expiresAt: number }>();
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

  const apiKey = process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY;
  if (!apiKey) throw new Error('FIREBASE_API_KEY is not set');

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
  );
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
  tokenCache.set(idToken, { user, expiresAt: Date.now() + TOKEN_TTL_MS });
  return user;
}

export async function authenticateRequest(
  headers: Record<string, string | string[] | undefined>,
  options: { requireVerifiedEmail?: boolean } = {},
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
  if (options.requireVerifiedEmail && !user.emailVerified) {
    return { status: 403, body: { error: 'Verify your email address to continue.' } };
  }
  return user;
}

async function authenticate(
  headers: Record<string, string | string[] | undefined>,
): Promise<DbApiResult | AuthUser> {
  // Security model (security_spec.md + issue #18): workspace access requires a
  // verified email. Fail closed when verification cannot be established.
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

function resolveCollection(name: unknown): { table: string; scope: 'workspace_id' | 'id' } {
  const key = typeof name === 'string' ? name : '';
  const found = COLLECTIONS[key];
  if (!found) throw new DbError(400, `Unknown collection: ${key}`);
  return found;
}

class DbError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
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
  await client.query(
    `insert into crm.users (id, email, last_seen_at) values ($1, $2, now())
     on conflict (id) do update set email = coalesce(excluded.email, crm.users.email), last_seen_at = now()`,
    [user.uid, user.email],
  );
  await client.query(
    `insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)
     on conflict (id) do nothing`,
    [user.uid, user.email],
  );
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
