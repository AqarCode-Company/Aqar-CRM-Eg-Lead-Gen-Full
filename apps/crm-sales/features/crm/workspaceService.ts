import { doc, getDoc, type DbHandle } from '@aqar/api-client';

const db: DbHandle = { kind: 'postgres-api' };
export const DEFAULT_WORKSPACE_TIMEZONE = 'Africa/Cairo';

/**
 * Reads the active workspace document through the token-backed API client.
 * The API derives workspace scope from the verified Firebase session; ownerId
 * is retained only to match the existing client data-layer contract.
 */
export async function fetchWorkspaceTimezone(ownerId: string): Promise<string> {
  const snapshot = await getDoc(doc(db, 'workspaces', ownerId));
  if (!snapshot.exists()) return DEFAULT_WORKSPACE_TIMEZONE;

  const configuredTimezone = snapshot.data().timezone;
  if (typeof configuredTimezone !== 'string' || !configuredTimezone.trim()) {
    return DEFAULT_WORKSPACE_TIMEZONE;
  }

  try {
    // Reject malformed/stale preferences rather than letting Intl throw in a screen.
    new Intl.DateTimeFormat('en', { timeZone: configuredTimezone }).format(0);
    return configuredTimezone;
  } catch {
    return DEFAULT_WORKSPACE_TIMEZONE;
  }
}
