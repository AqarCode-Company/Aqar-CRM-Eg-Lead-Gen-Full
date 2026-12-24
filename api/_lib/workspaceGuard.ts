/**
 * The demo workspace is read-only.
 *
 * The generic write path in db.ts refuses every table for a demo workspace, but a module that writes
 * its own statements never goes through it. That check had been copied into each such module -
 * channelFeeds, workMatching, delivery, solutions, and commercial proposals on its way in - which is
 * one copy per author to forget. It lives here once.
 *
 * What the guard allows is exactly the demo workspace's own row: provisioning writes
 * `crm.workspaces` before any of this runs, and a workspace row that does not exist yet is not a
 * demo one, so the answer for a missing row is "not refused" rather than "refused".
 */
import { getDbPool, type DbApiResult } from './db.js';

export const DEMO_READ_ONLY = {
  status: 403,
  body: { error: 'This is a demo workspace: it can be read but not changed.', code: 'DEMO_READ_ONLY' },
} as const;

/** Null when the workspace may be written, the refusal otherwise. */
export async function assertWritableWorkspace(workspaceId: string): Promise<DbApiResult | null> {
  const result = await getDbPool().query<{ is_demo: boolean }>(
    'select is_demo from crm.workspaces where id = $1',
    [workspaceId],
  );
  return result.rows[0]?.is_demo ? { status: DEMO_READ_ONLY.status, body: { ...DEMO_READ_ONLY.body } } : null;
}
