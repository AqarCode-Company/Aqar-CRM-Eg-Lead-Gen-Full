/**
 * Bearer API tokens (`aqc_...`): the Instinct integration's way into the app's own API.
 *
 * A token resolves to one workspace and a fixed scope set. It is looked up by hash on every request
 * (no cache, so a revoked token stops working on the next call) and can only reach the actions in
 * TOKEN_ACTIONS. Anything not listed there, including minting tokens, provider keys, settings and
 * deciding proposals, is refused for a token no matter which scopes it holds. A token can read,
 * and it can submit a proposal; it can never apply one.
 */
import { createHash } from 'node:crypto';
import type { DbApiResult } from './db.js';

export const TOKEN_PREFIX = 'aqc_';

export const TOKEN_SCOPES = [
  'companies:read',
  'contacts:read',
  'opportunities:read',
  'competitors:read',
  'proposals:read',
  'proposals:create',
  'assistant:chat',
  'comms:write',
  'comms:queue',
] as const;
export type TokenScope = (typeof TOKEN_SCOPES)[number];

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface TokenIdentity {
  tokenId: string;
  workspaceId: string;
  scopes: string[];
}

/** Action name -> the scope that allows it. A collection action is resolved by collection below. */
export const TOKEN_ACTIONS: Record<string, TokenScope> = {
  'companies-page': 'companies:read',
  'contacts-page': 'contacts:read',
  board: 'opportunities:read',
  'competitors-page': 'competitors:read',
  'competitor-detail': 'competitors:read',
  'competitor-overview': 'competitors:read',
  'competitor-capability-coverage': 'competitors:read',
  'competitor-compare': 'competitors:read',
  'market-insights': 'competitors:read',
  'assistant-proposals': 'proposals:read',
  'assistant-propose': 'proposals:create',
  'assistant-chat': 'assistant:chat',
  'comms-ingest': 'comms:write',
  'comms-queue': 'comms:queue',
  'comms-results': 'comms:write',
};

/** Generic reads (`query`, `get`, `count`) are limited to these collections. */
export const TOKEN_COLLECTIONS: Record<string, TokenScope> = {
  companies: 'companies:read',
  contacts: 'contacts:read',
  opportunities: 'opportunities:read',
  competitors: 'competitors:read',
  competitorServices: 'competitors:read',
  competitorMarketPresence: 'competitors:read',
  competitorDigitalPresence: 'competitors:read',
  competitorTechClaims: 'competitors:read',
  competitorPricingObservations: 'competitors:read',
  competitorReviews: 'competitors:read',
  competitorCompanyLinks: 'competitors:read',
};

export function isTokenHeader(headers: Record<string, string | string[] | undefined>): string | null {
  const raw = headers.authorization ?? headers.Authorization;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const match = /^Bearer (aqc_[A-Za-z0-9]+)$/.exec((value ?? '').trim());
  return match ? match[1] : null;
}

export function requiredScope(action: string, body: unknown): TokenScope | null {
  if (action === 'query' || action === 'get' || action === 'count') {
    const collection = (body as { collection?: unknown } | null)?.collection;
    return typeof collection === 'string' && Object.hasOwn(TOKEN_COLLECTIONS, collection)
      ? TOKEN_COLLECTIONS[collection]
      : null;
  }
  return Object.hasOwn(TOKEN_ACTIONS, action) ? TOKEN_ACTIONS[action] : null;
}

type Queryable = { query: (sql: string, params: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> };

/** Resolve a token and record that it was used, in one statement. Revoked tokens match nothing. */
export async function resolveToken(pool: Queryable, token: string): Promise<TokenIdentity | null> {
  const result = await pool.query(
    `update crm.api_tokens set last_used_at = now()
      where token_hash = $1 and revoked_at is null and expires_at > now()
      returning id, workspace_id, scopes`,
    [hashToken(token)],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    tokenId: String(row.id),
    workspaceId: String(row.workspace_id),
    scopes: Array.isArray(row.scopes) ? (row.scopes as string[]) : [],
  };
}

export type TokenDecision =
  | { ok: true; identity: TokenIdentity }
  | { ok: false; result: DbApiResult };

export async function authorizeToken(
  pool: Queryable,
  token: string,
  action: string,
  body: unknown,
): Promise<TokenDecision> {
  const identity = await resolveToken(pool, token);
  if (!identity) {
    return { ok: false, result: { status: 401, body: { error: 'Invalid, expired or revoked token.' } } };
  }
  const needed = requiredScope(action, body);
  if (!needed) {
    return { ok: false, result: { status: 403, body: { error: 'This action is not available to API tokens.' } } };
  }
  if (!identity.scopes.includes(needed)) {
    return { ok: false, result: { status: 403, body: { error: `This token lacks the ${needed} scope.` } } };
  }
  return { ok: true, identity };
}
