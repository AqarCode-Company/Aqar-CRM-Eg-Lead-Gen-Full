/**
 * Attachments: the file itself in object storage, the row that describes it, and the audit row that
 * records who put it there.
 *
 * The storage is the one this repository already uses - `api/_lib/mediaStore.ts`, an S3-compatible
 * bucket configured by environment, signed in code with SigV4, failing closed when a variable is
 * missing. There is no second store and no local-disk fallback: a file written to a serverless
 * function's disk is gone on the next invocation, and the screen would then list an attachment whose
 * bytes no longer exist.
 *
 * The bytes travel inside the JSON request as base64. The API has one body reader and it reads JSON
 * (`api/_lib/http.ts`); adding a multipart parser for this one action would be a second request
 * format for every adapter to learn. The cost is size, so the limit is explicit and small (5 MiB of
 * decoded bytes, which is 6.8 MiB of base64), and the refusal names the limit.
 *
 * The insert and its audit row are one statement: two CTEs, so the attachment and the record of it
 * either both land or neither does.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';
import { attachmentKey, mediaConfig, presignGetObject, putObject } from './mediaStore.js';

export const ATTACHMENT_ENTITIES = ['idea', 'company', 'opportunity', 'delivery_project'] as const;
export type AttachmentEntity = (typeof ATTACHMENT_ENTITIES)[number];

/** The parent each entity names, and the column on `crm.attachments` that points at it. */
const ENTITY_PARENT: Record<AttachmentEntity, { table: string; column: string }> = {
  idea: { table: 'crm.ideas', column: 'idea_id' },
  company: { table: 'crm.companies', column: 'company_id' },
  opportunity: { table: 'crm.opportunities', column: 'opportunity_id' },
  // A client document on a delivery project is the same attachment the CRM already stores, not a
  // second store beside it: migration 0046 gave it a parent column of its own.
  delivery_project: { table: 'crm.delivery_projects', column: 'delivery_project_id' },
};

/** 5 MiB of decoded bytes. The screen says the same number, so a refusal is never a surprise. */
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
/** How long a download link stays valid. Short, because the list can be reopened. */
const DOWNLOAD_URL_TTL_SECONDS = 300;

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

function entityOf(value: unknown): AttachmentEntity | null {
  const candidate = text(value, 20);
  return (ATTACHMENT_ENTITIES as readonly string[]).includes(candidate) ? (candidate as AttachmentEntity) : null;
}

interface AttachmentRow {
  id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  storage_key: string | null;
  external_url: string | null;
  notes: string | null;
  created_by_uid: string | null;
  created_at: Date;
}

const ATTACHMENT_COLUMNS = `id, file_name, mime_type, size_bytes, storage_key, external_url,
  notes, created_by_uid, created_at`;

/**
 * The row a screen reads, plus a link it can follow.
 *
 * The bucket is private, so the link is a presigned GET for this one key. When storage is not
 * configured the row is still returned - the metadata is real even if the file cannot be fetched -
 * and `downloadUrl` is null, which is what the screen shows as "the file cannot be opened here".
 */
function toAttachment(row: AttachmentRow, downloadUrl: string | null) {
  return {
    id: row.id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    notes: row.notes,
    externalUrl: row.external_url,
    uploadedBy: row.created_by_uid,
    createdAt: row.created_at,
    downloadUrl,
  };
}

function downloadUrlFor(storageKey: string | null): string | null {
  if (!storageKey) return null;
  const config = mediaConfig();
  if (!config.ok) return null;
  try {
    return presignGetObject({ config: config.config, key: storageKey, expiresIn: DOWNLOAD_URL_TTL_SECONDS });
  } catch {
    // A malformed endpoint is not a reason to fail the list: the row is still the answer.
    return null;
  }
}

export async function attachmentsPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const entity = entityOf(payload.entity);
  if (!entity) return fail(400, 'Unknown record kind.', 'bad_entity');
  const entityId = text(payload.entityId, 80);
  if (!entityId) return fail(400, 'Which record?', 'no_record');
  const limit = Math.min(Math.max(Math.trunc(Number(payload.limit)) || 50, 1), 200);

  const parent = ENTITY_PARENT[entity];
  const result = await getDbPool().query<AttachmentRow>(
    `select ${ATTACHMENT_COLUMNS} from crm.attachments
      where workspace_id = $1 and ${parent.column} = $2
      order by created_at desc, id desc
      limit $3`,
    [user.uid, entityId, limit],
  );
  return {
    status: 200,
    body: {
      attachments: result.rows.map((row) => toAttachment(row, downloadUrlFor(row.storage_key))),
      maxBytes: ATTACHMENT_MAX_BYTES,
    },
  };
}

export async function attachmentUpload(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;

  const payload = asRecord(body);
  const entity = entityOf(payload.entity);
  if (!entity) return fail(400, 'Unknown record kind.', 'bad_entity');
  const entityId = text(payload.entityId, 80);
  if (!entityId) return fail(400, 'Which record?', 'no_record');
  const fileName = text(payload.fileName, 200);
  if (!fileName) return fail(400, 'A file name is required.', 'file_name_required');
  const mimeType = text(payload.mimeType, 120) || 'application/octet-stream';
  const notes = text(payload.notes, 1000) || null;
  const encoded = typeof payload.contentBase64 === 'string' ? payload.contentBase64.trim() : '';
  if (!encoded) return fail(400, 'The file content is empty.', 'content_required');
  if (!/^[A-Za-z0-9+/\s]+={0,2}$/.test(encoded)) return fail(400, 'The file content is not base64.', 'bad_content');

  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.byteLength === 0) return fail(400, 'The file content is empty.', 'content_required');
  if (bytes.byteLength > ATTACHMENT_MAX_BYTES) {
    return fail(413, `Files are limited to ${Math.floor(ATTACHMENT_MAX_BYTES / (1024 * 1024))} MB.`, 'too_large');
  }

  const parent = ENTITY_PARENT[entity];
  const exists = await getDbPool().query(`select 1 from ${parent.table} where id = $1 and workspace_id = $2`, [
    entityId,
    user.uid,
  ]);
  if (!exists.rowCount) return fail(404, 'No such record.', 'not_found');

  const config = mediaConfig();
  if (!config.ok) {
    // The screen says "the upload failed" in the owner's language and nothing else: without this the
    // job log shows a request that produced no row and no reason, which is what a silent 503 looks
    // like from outside.
    console.error(`attachment-upload media_not_configured: ${config.missing.join(', ')} missing.`);
    return {
      status: 503,
      body: {
        error: `Attachment storage is not configured: ${config.missing.join(', ')} missing.`,
        code: 'media_not_configured',
        missing: config.missing,
      },
    };
  }

  const attachmentId = randomUUID();
  const key = attachmentKey(user.uid, entity, entityId, fileName);
  const stored = await putObject({ config: config.config, key, body: bytes, contentType: mimeType });
  if (!stored.ok) {
    console.error(`attachment-upload upload_failed: ${stored.error}`);
    return fail(502, stored.error, 'upload_failed');
  }

  const actor = user.email ?? user.uid;
  const inserted = await getDbPool().query<AttachmentRow & { audit_rows: number }>(
    `with parent as (
       select id from ${parent.table} where id = $3 and workspace_id = $1
     ), inserted as (
       insert into crm.attachments
         (id, workspace_id, ${parent.column}, file_name, mime_type, size_bytes, storage_key, notes, created_by_uid)
       select $4, $1, $3, $5, $6, $7, $8, $9, $10
         from parent
       returning ${ATTACHMENT_COLUMNS}
     ), logged as (
       insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
          previous_values, new_values, changed_fields)
       select $11, $1, 'user', $10, 'attachment_uploaded', $2, $3,
              null,
              jsonb_build_object(
                'attachmentId', inserted.id,
                'fileName', inserted.file_name,
                'mimeType', inserted.mime_type,
                'sizeBytes', inserted.size_bytes),
              array['attachments']::text[]
         from inserted
       returning id
     )
     select inserted.*, (select count(*)::int from logged) as audit_rows
       from inserted`,
    [user.uid, entity, entityId, attachmentId, fileName, mimeType, bytes.byteLength, key, notes, actor, randomUUID()],
  );

  const row = inserted.rows[0];
  if (!row) {
    // The record was there a moment ago and is gone now; the object just written has no owner, so
    // the request fails loudly rather than leaving bytes nobody can find from a row.
    return fail(404, 'No such record.', 'not_found');
  }
  return { status: 200, body: { attachment: toAttachment(row, downloadUrlFor(row.storage_key)) } };
}
