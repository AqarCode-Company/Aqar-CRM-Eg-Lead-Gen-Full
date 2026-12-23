/**
 * The API-token scopes the server accepts, in one place for every screen.
 *
 * The source of truth is `TOKEN_SCOPES` in `api/_lib/tokenAuth.ts`. This list mirrors it
 * for the UI: a token can only ever be granted a scope the server already understands.
 * Keep both lists in sync when a scope is added or removed.
 */
export const API_TOKEN_SCOPES = [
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

export type ApiTokenScope = (typeof API_TOKEN_SCOPES)[number];
