/**
 * One record's audit history: who changed what, and when.
 *
 * `crm.audit_logs` is written by every path that changes a record - the idea transitions and the
 * evaluation here, the generic write path in db.ts, commercial proposals, the assistant. Nothing
 * read it back per record: the only surfaces were the workspace-wide list in Growth & Operations and
 * the thin tab on the company screen, which showed the action and the field names but never the
 * values. "Who changed what" needs the values, so this returns `previous_values` and `new_values`
 * with the row, and the screen renders the difference.
 *
 * Every statement is scoped by the authenticated workspace (`user.uid`), never by the body: an
 * entity id from another workspace returns an empty history, not a 404 that would confirm the record
 * exists somewhere else.
 *
 * The read is bounded by the index added in 0044, `(workspace_id, entity, entity_id, created_at
 * desc)`. Without it this is a scan of the workspace's whole log, ordered, for one record.
 */
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function fail(status: number, error: string, code?: string): DbApiResult {
  return { status, body: code ? { error, code } : { error } };
}

export interface AuditHistoryRow {
  id: string;
  action: string;
  entity: string;
  entity_id: string;
  actor_type: string;
  actor_label: string;
  changed_fields: string[];
  previous_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  created_at: Date;
}

const AUDIT_COLUMNS = `id, action, entity, entity_id, actor_type, actor_label,
  changed_fields, previous_values, new_values, created_at`;

export function toAuditEntry(row: AuditHistoryRow) {
  return {
    id: row.id,
    action: row.action,
    entity: row.entity,
    entityId: row.entity_id,
    actorType: row.actor_type,
    actorLabel: row.actor_label,
    changedFields: row.changed_fields ?? [],
    previousValues: row.previous_values,
    newValues: row.new_values,
    createdAt: row.created_at,
  };
}

export async function auditHistoryPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const entity = text(payload.entity, 40);
  const entityId = text(payload.entityId, 80);
  if (!entity || !entityId) {
    return fail(400, 'Which record? An entity and its id are required.', 'bad_request');
  }

  const params: unknown[] = [user.uid, entity, entityId];
  const clauses = ['workspace_id = $1', 'entity = $2', 'entity_id = $3'];

  const cursor = asRecord(payload.cursor);
  const cursorId = text(cursor.id, 80);
  const cursorAt = text(cursor.createdAt, 40);
  if (cursorId && cursorAt) {
    params.push(cursorAt, cursorId);
    clauses.push(`(created_at, id) < ($${params.length - 1}::timestamptz, $${params.length})`);
  }

  const limit = Math.min(Math.max(Math.trunc(Number(payload.limit)) || 50, 1), 200);
  params.push(limit + 1);
  const result = await getDbPool().query<AuditHistoryRow>(
    `select ${AUDIT_COLUMNS} from crm.audit_logs
      where ${clauses.join(' and ')}
      order by created_at desc, id desc
      limit $${params.length}`,
    params,
  );

  const hasMore = result.rows.length > limit;
  const page = hasMore ? result.rows.slice(0, limit) : result.rows;
  const last = page[page.length - 1];
  return {
    status: 200,
    body: {
      entries: page.map(toAuditEntry),
      hasMore,
      nextCursor: hasMore && last ? { createdAt: last.created_at, id: last.id } : null,
    },
  };
}
