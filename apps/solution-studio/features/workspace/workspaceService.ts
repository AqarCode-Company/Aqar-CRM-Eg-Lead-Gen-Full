import { doc, getDoc, type DbHandle } from '@aqar/api-client';

const db: DbHandle = { kind: 'postgres-api' };

/** The database default, and the fallback when a workspace has no usable value of its own. */
export const DEFAULT_WORKSPACE_TIMEZONE = 'Africa/Cairo';
export const DEFAULT_PAGE_SIZE = 50;

/**
 * The workspace record, as this app reads it.
 *
 * The API derives workspace scope from the verified Firebase session, so `ownerId` is the
 * signed-in user and the row returned is theirs; a client-supplied workspace id would be
 * rejected there rather than trusted here.
 */
export interface WorkspaceSummary {
  id: string;
  ownerName: string | null;
  ownerEmail: string | null;
  locale: 'ar' | 'en';
  timezone: string;
  pageSize: number;
  /** ISO string, or null when the workspace predates the column or has no value. */
  createdAt: string | null;
  /**
   * False when the workspace row does not exist yet - the API provisions it on the first write,
   * not on a read - so the values shown then come from the session rather than the database.
   */
  provisioned: boolean;
}

/** What the session itself knows, used for the fields a workspace row has not been created for yet. */
export interface SessionIdentity {
  email: string | null;
  displayName: string | null;
}

/**
 * Reads the signed-in workspace through the token-backed API client, the same client and the same
 * `workspaces` collection the CRM and market-research apps read (see
 * `apps/crm-sales/features/crm/workspaceService.ts`). Values are validated rather than trusted:
 * a malformed timezone falls back instead of throwing inside a screen, and a page size that is not
 * a positive number falls back to the database default.
 */
export async function fetchWorkspaceSummary(
  ownerId: string,
  session: SessionIdentity,
): Promise<WorkspaceSummary> {
  const snapshot = await getDoc(doc(db, 'workspaces', ownerId));
  if (!snapshot.exists()) {
    return {
      id: ownerId,
      ownerName: session.displayName,
      ownerEmail: session.email,
      locale: 'ar',
      timezone: DEFAULT_WORKSPACE_TIMEZONE,
      pageSize: DEFAULT_PAGE_SIZE,
      createdAt: null,
      provisioned: false,
    };
  }

  const data = snapshot.data() ?? {};
  return {
    id: snapshot.id,
    ownerName: text(data.ownerName) ?? session.displayName,
    ownerEmail: text(data.ownerEmail) ?? session.email,
    locale: data.locale === 'en' ? 'en' : 'ar',
    timezone: validTimezone(text(data.timezone)) ?? DEFAULT_WORKSPACE_TIMEZONE,
    pageSize: positiveInteger(data.pageSize) ?? DEFAULT_PAGE_SIZE,
    createdAt: isoDate(data.createdAt),
    provisioned: true,
  };
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function positiveInteger(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/** Rejects a stale or malformed preference instead of letting `Intl` throw in a screen. */
function validTimezone(value: string | null): string | null {
  if (!value) return null;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value }).format(0);
    return value;
  } catch {
    return null;
  }
}

/** The API returns a timestamptz as JSON; a driver that hands back a Date is accepted too. */
function isoDate(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  if (value && typeof value === 'object' && 'seconds' in value) {
    const seconds = Number((value as { seconds: unknown }).seconds);
    return Number.isFinite(seconds) ? new Date(seconds * 1000).toISOString() : null;
  }
  return null;
}
