/**
 * The workspace rules the write executor enforces, stated as rules rather than as SQL.
 *
 * Each function takes the facts the executor already has and answers with the refusal it should
 * return, or `null` when the write may proceed. The messages and codes are the ones
 * `api/_lib/db.ts` returns today: a screen switches on the code (`DEMO_READ_ONLY`,
 * `IMMUTABLE_OWNERSHIP_FIELD`, ...), so a code that changes here changes what a person is told.
 *
 * Why the rules live in a package at all: five handlers already ask the demo question
 * (`db.ts`, `solutions.ts`, `delivery.ts`, `workMatching.ts`, `channelFeeds.ts`) and the answer has
 * to be the same in all five. Stating it once is how that stays true when a sixth appears.
 */

export interface WriteRefusal {
  status: number;
  /** The stable code the screen translates. The message is for logs. */
  code: string;
  message: string;
}

/**
 * Collections whose row is the caller's own record, not business data. A demo workspace may still
 * write its own workspace row, because the app opens by writing it and cannot boot without it.
 */
const SELF_RECORD_TABLES: readonly string[] = ['workspaces'];

/**
 * The demo workspace a reviewer signs into is read-only. Reads stay open, so every tab still shows
 * its data; only writes are refused, and they are refused at the executor rather than in the screen
 * so no route, dialog or agent can write into it.
 */
export function demoWorkspaceWriteRefusal(input: {
  isDemo: boolean;
  /** The resolved table name, not the collection name the caller sent. */
  table: string;
}): WriteRefusal | null {
  if (!input.isDemo) return null;
  if (SELF_RECORD_TABLES.includes(input.table)) return null;
  return {
    status: 403,
    code: 'DEMO_READ_ONLY',
    message: 'This is a demo workspace: it can be read but not changed.',
  };
}

/**
 * `is_demo` is server-controlled. A caller may echo the current value back (the workspace document
 * is written whole on boot) but may not change it in either direction.
 */
export function demoFlagWriteRefusal(input: {
  table: string;
  column: string;
  requested: unknown;
  current: boolean;
}): WriteRefusal | null {
  if (input.table !== 'workspaces' || input.column !== 'is_demo') return null;
  if (input.requested === input.current) return null;
  return {
    status: 400,
    code: 'IMMUTABLE_WORKSPACE_FLAG',
    message: 'Demo workspace status is server-controlled.',
  };
}

/**
 * The tenant-boundary fields. A caller may send the value the server already derived for it and the
 * field is dropped from the assignment; any other value is refused rather than quietly corrected,
 * because a write that silently retargets a workspace is how one tenant's row lands in another's.
 */
export function ownershipWriteRefusal(input: {
  column: string;
  requested: unknown;
  /** The workspace the verified principal resolves to. Never a value from the request. */
  verifiedWorkspaceId: string;
}): WriteRefusal | null {
  if (input.column !== 'workspace_id' && input.column !== 'owner_id') return null;
  if (input.requested === input.verifiedWorkspaceId) return null;
  return {
    status: 400,
    code: 'IMMUTABLE_OWNERSHIP_FIELD',
    message: 'Workspace ownership must match the authenticated identity.',
  };
}

/** ID-scoped collections (`users`, `workspaces`) are self-only: one principal, one row. */
export function selfScopedRecordRefusal(input: {
  scope: 'id' | 'workspace_id';
  id: string;
  verifiedWorkspaceId: string;
}): WriteRefusal | null {
  if (input.scope !== 'id') return null;
  if (input.id === input.verifiedWorkspaceId) return null;
  return {
    status: 403,
    code: 'WORKSPACE_ACCESS_DENIED',
    message: 'You can only modify your own identity and workspace records.',
  };
}

/** An identity or workspace row has no generic delete: deleting it would delete the tenant. */
export function selfScopedDeleteRefusal(scope: 'id' | 'workspace_id'): WriteRefusal | null {
  if (scope !== 'id') return null;
  return {
    status: 403,
    code: 'ID_SCOPED_DELETE_FORBIDDEN',
    message: 'Identity and workspace records cannot be deleted through generic writes.',
  };
}

/**
 * An upsert whose id already belongs to another workspace is a conflict, not an update: the
 * conflict branch of the statement carries `where workspace_id = excluded.workspace_id`, so a
 * foreign row yields no returned row and the write is refused here instead of succeeding quietly.
 */
export const FOREIGN_WORKSPACE_CONFLICT: WriteRefusal = {
  status: 409,
  code: 'WORKSPACE_CONFLICT',
  message: 'The record ID is already owned by another workspace.',
};
