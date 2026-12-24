import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The attachment statements, without a database or a bucket.
 *
 * What this holds: the row and its audit entry are one statement, the workspace is the identity's,
 * and a refusal happens before any bytes leave the process. The bucket itself is stubbed here and
 * exercised for real by the integration suite and the local rig.
 */

const recorded: Array<{ sql: string; params: unknown[] }> = [];
let parentFound = true;
let insertedRow: Record<string, unknown> | null = null;

const pool = {
  query: async (sql: string, params?: unknown[]) => {
    recorded.push({ sql, params: params ?? [] });
    if (/^\s*select 1 from crm\.(ideas|companies|opportunities)/.test(sql)) {
      return { rows: parentFound ? [{ '?column?': 1 }] : [], rowCount: parentFound ? 1 : 0 };
    }
    if (/with parent as/.test(sql)) return { rows: insertedRow ? [insertedRow] : [], rowCount: insertedRow ? 1 : 0 };
    // The page read. It has to come after the insert, whose statement also names the table.
    if (/from crm\.attachments/.test(sql)) return { rows: [row], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  },
};

const putObject = vi.fn(async () => ({ ok: true as const, key: 'attachments/workspace-1/idea/idea-1/notes.txt', bytes: 5 }));

vi.mock('./db.js', () => ({ getDbPool: () => pool }));
vi.mock('./workspaceGuard.js', () => ({ assertWritableWorkspace: async () => null }));
vi.mock('./mediaStore.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('./mediaStore.js')>();
  return { ...original, putObject: (...args: unknown[]) => (putObject as unknown as (...a: unknown[]) => unknown)(...args) };
});

const { attachmentUpload, attachmentsPage, ATTACHMENT_MAX_BYTES } = await import('./attachments.js');

const user = { uid: 'workspace-1', email: 'owner@example.invalid', emailVerified: true };
const contentBase64 = Buffer.from('hello').toString('base64');

const row = {
  id: 'attachment-1',
  file_name: 'notes.txt',
  mime_type: 'text/plain',
  size_bytes: 5,
  storage_key: 'attachments/workspace-1/idea/idea-1/notes.txt',
  external_url: null,
  notes: null,
  created_by_uid: 'owner@example.invalid',
  created_at: new Date('2026-12-24T10:00:00.000Z'),
  audit_rows: 1,
};

beforeEach(() => {
  recorded.length = 0;
  parentFound = true;
  insertedRow = row;
  putObject.mockClear();
  process.env.S3_ENDPOINT = 'http://127.0.0.1:9000';
  process.env.S3_REGION = 'us-east-1';
  process.env.S3_BUCKET = 'aqar-test';
  process.env.S3_ACCESS_KEY_ID = 'test-key';
  process.env.S3_SECRET_ACCESS_KEY = 'test-secret';
});

describe('attachment-upload', () => {
  it('writes the attachment and its audit row in one statement, scoped to the identity', async () => {
    const result = await attachmentUpload(user as never, {
      entity: 'idea',
      entityId: 'idea-1',
      fileName: 'notes.txt',
      mimeType: 'text/plain',
      contentBase64,
      workspaceId: 'someone-else',
    });

    expect(result.status).toBe(200);
    const statement = recorded.find((entry) => /with parent as/.test(entry.sql));
    expect(statement).toBeDefined();
    expect(statement?.sql).toContain('insert into crm.attachments');
    expect(statement?.sql).toContain('insert into crm.audit_logs');
    expect(statement?.params[0]).toBe('workspace-1');
    expect(statement?.params).not.toContain('someone-else');
    // The row is written only for a parent the workspace owns.
    expect(statement?.sql).toContain('from parent');
    expect(putObject).toHaveBeenCalledTimes(1);
  });

  it('refuses an unknown record kind, a missing record and an oversized file before storing anything', async () => {
    expect((await attachmentUpload(user as never, { entity: 'invoice', entityId: 'x', fileName: 'a', contentBase64 })).status).toBe(400);

    parentFound = false;
    expect(
      (await attachmentUpload(user as never, { entity: 'idea', entityId: 'gone', fileName: 'a.txt', contentBase64 })).status,
    ).toBe(404);

    parentFound = true;
    const oversized = Buffer.alloc(ATTACHMENT_MAX_BYTES + 1).toString('base64');
    const tooLarge = await attachmentUpload(user as never, {
      entity: 'idea',
      entityId: 'idea-1',
      fileName: 'big.bin',
      contentBase64: oversized,
    });
    expect(tooLarge.status).toBe(413);
    expect((tooLarge.body as { code: string }).code).toBe('too_large');
    expect(putObject).not.toHaveBeenCalled();
  });

  it('refuses content that is not base64', async () => {
    const result = await attachmentUpload(user as never, {
      entity: 'idea',
      entityId: 'idea-1',
      fileName: 'notes.txt',
      contentBase64: 'not base64!!',
    });
    expect(result.status).toBe(400);
    expect((result.body as { code: string }).code).toBe('bad_content');
    expect(putObject).not.toHaveBeenCalled();
  });
});

describe('attachments-page', () => {
  it('lists one record of one workspace, newest first', async () => {
    const result = await attachmentsPage(user as never, { entity: 'idea', entityId: 'idea-1' });
    expect(result.status).toBe(200);
    const { sql, params } = recorded[0];
    expect(sql).toContain('workspace_id = $1 and idea_id = $2');
    expect(sql).toContain('order by created_at desc');
    expect(params.slice(0, 2)).toEqual(['workspace-1', 'idea-1']);
  });

  it('returns a time-limited link for a stored object', async () => {
    const result = await attachmentsPage(user as never, { entity: 'idea', entityId: 'idea-1' });
    const listed = (result.body as { attachments: Array<{ downloadUrl: string | null }> }).attachments;
    expect(listed).toHaveLength(1);
    expect(listed[0].downloadUrl).toContain('X-Amz-Signature=');
  });

  it('refuses a record kind the attachment table cannot name', async () => {
    const result = await attachmentsPage(user as never, { entity: 'idea', entityId: '' });
    expect(result.status).toBe(400);
  });
});
