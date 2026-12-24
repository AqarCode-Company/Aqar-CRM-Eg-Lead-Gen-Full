import { createServer, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Idea evaluation, its audit history and its attachments, against a real PostgreSQL database and a
 * real HTTP bucket.
 *
 * The database proves the two things a mocked pool cannot: the evaluation and its audit row are
 * committed together, and every statement is confined to the authenticated workspace. The bucket is
 * a local S3-compatible stub - it accepts the signed PUT the API sends and answers the presigned GET
 * the list hands back - so the upload path is exercised end to end without a hosted credential.
 */
const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('idea evaluation, audit history and attachments (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const wsA = `detail-ws-a-${run}`;
  const wsB = `detail-ws-b-${run}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let ideas: typeof import('./ideas');
  let audit: typeof import('./auditHistory');
  let attachments: typeof import('./attachments');
  let ideaId = '';
  let sectorA = '';

  const objects = new Map<string, Buffer>();
  const puts: Array<{ path: string; authorization: string | undefined }> = [];
  let bucket: Server;

  beforeAll(async () => {
    // A stub bucket: the API signs the PUT, this records that it did, and the bytes are kept so the
    // presigned GET can be followed.
    bucket = createServer((request, response) => {
      const path = decodeURIComponent((request.url ?? '/').split('?')[0] ?? '/');
      if (request.method === 'PUT') {
        const chunks: Buffer[] = [];
        request.on('data', (chunk: Buffer) => chunks.push(chunk));
        request.on('end', () => {
          objects.set(path, Buffer.concat(chunks));
          puts.push({ path, authorization: request.headers.authorization });
          response.statusCode = 200;
          response.end();
        });
        return;
      }
      if (request.method === 'GET') {
        const body = objects.get(path);
        response.statusCode = body ? 200 : 404;
        response.end(body ?? '');
        return;
      }
      response.statusCode = 405;
      response.end();
    });
    await new Promise<void>((resolve) => bucket.listen(0, '127.0.0.1', resolve));
    const address = bucket.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    process.env.S3_ENDPOINT = `http://127.0.0.1:${port}`;
    process.env.S3_REGION = 'us-east-1';
    process.env.S3_BUCKET = 'aqar-test';
    process.env.S3_ACCESS_KEY_ID = 'test-key';
    process.env.S3_SECRET_ACCESS_KEY = 'test-secret';

    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    ideas = await import('./ideas');
    audit = await import('./auditHistory');
    attachments = await import('./attachments');

    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)', [
      wsA,
      `${wsA}@example.invalid`,
      wsB,
      `${wsB}@example.invalid`,
    ]);
    for (const ws of [wsA, wsB]) {
      await pool.query(
        `insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1,$2,'test','اختبار','Test')`,
        [`${ws}-sec`, ws],
      );
    }
    sectorA = `${wsA}-sec`;
    const created = await ideas.ideaSave(userA, { title: 'فكرة للتقييم', sectorId: sectorA });
    expect(created.status).toBe(200);
    ideaId = (created.body as { idea: { id: string } }).idea.id;
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[wsA, wsB]]);
      const db = await import('./db');
      await db.closeDbPool();
    }
    if (bucket) await new Promise<void>((resolve) => bucket.close(() => resolve()));
  });

  const auditRows = async (workspace: string) =>
    pool.query<{ action: string; actor_label: string; previous_values: Record<string, unknown> | null; new_values: Record<string, unknown> | null }>(
      'select action, actor_label, previous_values, new_values from crm.audit_logs where workspace_id = $1 and entity_id = $2 order by created_at desc',
      [workspace, ideaId],
    );

  it('stores the score against the sector it was given in, and records it in the same transaction', async () => {
    const result = await ideas.ideaEvaluate(userA, { id: ideaId, impact: 5, confidence: 4, effort: 2, notes: 'قوية' });
    expect(result.status).toBe(200);

    const stored = await pool.query<{
      evaluation_impact: number;
      evaluation_confidence: number;
      evaluation_effort: number;
      evaluation_sector_id: string;
      evaluated_by: string;
    }>(
      'select evaluation_impact, evaluation_confidence, evaluation_effort, evaluation_sector_id, evaluated_by from crm.ideas where id = $1 and workspace_id = $2',
      [ideaId, wsA],
    );
    expect(stored.rows[0]).toMatchObject({
      evaluation_impact: 5,
      evaluation_confidence: 4,
      evaluation_effort: 2,
      evaluation_sector_id: sectorA,
      evaluated_by: userA.email,
    });

    const rows = await auditRows(wsA);
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0].action).toBe('idea_evaluated');
    expect(rows.rows[0].new_values).toMatchObject({ impact: 5, confidence: 4, effort: 2, sectorId: sectorA });
  });

  it('re-scores in place and keeps one audit row per evaluation, with the previous values', async () => {
    await ideas.ideaEvaluate(userA, { id: ideaId, impact: 2, confidence: 2, effort: 4 });
    const rows = await auditRows(wsA);
    expect(rows.rows).toHaveLength(2);
    expect(rows.rows[0].new_values).toMatchObject({ impact: 2, confidence: 2, effort: 4 });
    expect(rows.rows[0].previous_values).toMatchObject({ impact: 5, confidence: 4, effort: 2 });
  });

  it('never evaluates another workspace idea, and records nothing when it refuses', async () => {
    const refused = await ideas.ideaEvaluate(userB, { id: ideaId, impact: 5, confidence: 5, effort: 1 });
    expect(refused.status).toBe(404);
    expect((await auditRows(wsB)).rows).toHaveLength(0);
    expect((await auditRows(wsA)).rows).toHaveLength(2);
  });

  it('reads one record history and nothing from another workspace', async () => {
    const mine = await audit.auditHistoryPage(userA, { entity: 'idea', entityId: ideaId });
    expect(mine.status).toBe(200);
    expect((mine.body as { entries: unknown[] }).entries).toHaveLength(2);

    const theirs = await audit.auditHistoryPage(userB, { entity: 'idea', entityId: ideaId });
    expect((theirs.body as { entries: unknown[] }).entries).toHaveLength(0);
  });

  it('uploads a file to the bucket, records it, lists it and serves it back', async () => {
    const content = Buffer.from('the actual attachment bytes');
    const uploaded = await attachments.attachmentUpload(userA, {
      entity: 'idea',
      entityId: ideaId,
      fileName: 'دراسة.pdf',
      mimeType: 'application/pdf',
      contentBase64: content.toString('base64'),
    });
    expect(uploaded.status).toBe(200);

    const attachment = (uploaded.body as { attachment: { id: string; downloadUrl: string | null } }).attachment;
    expect(attachment.downloadUrl).toContain('X-Amz-Signature=');

    // The API signed the PUT, and the bytes reached the bucket under the record's own prefix.
    expect(puts).toHaveLength(1);
    expect(puts[0].authorization).toContain('AWS4-HMAC-SHA256');
    expect(puts[0].path).toContain(`/aqar-test/attachments/${wsA}/idea/${ideaId}/`);
    expect(objects.get(puts[0].path)?.toString()).toBe(content.toString());

    const listed = await attachments.attachmentsPage(userA, { entity: 'idea', entityId: ideaId });
    const rows = (listed.body as { attachments: Array<{ fileName: string; downloadUrl: string | null }> }).attachments;
    expect(rows).toHaveLength(1);
    expect(rows[0].fileName).toBe('دراسة.pdf');

    // The presigned link the list handed back actually returns the file.
    const fetched = await fetch(rows[0].downloadUrl as string);
    expect(fetched.status).toBe(200);
    expect(Buffer.from(await fetched.arrayBuffer()).toString()).toBe(content.toString());

    // The upload wrote its own audit row, against the record it was uploaded from.
    const rowsAfter = await auditRows(wsA);
    expect(rowsAfter.rows[0].action).toBe('attachment_uploaded');
    expect(rowsAfter.rows[0].new_values).toMatchObject({ fileName: 'دراسة.pdf', sizeBytes: content.byteLength });
  });

  it('lists no attachment of another workspace and refuses to upload onto its record', async () => {
    const listed = await attachments.attachmentsPage(userB, { entity: 'idea', entityId: ideaId });
    expect((listed.body as { attachments: unknown[] }).attachments).toHaveLength(0);

    const refused = await attachments.attachmentUpload(userB, {
      entity: 'idea',
      entityId: ideaId,
      fileName: 'x.txt',
      contentBase64: Buffer.from('x').toString('base64'),
    });
    expect(refused.status).toBe(404);
  });
});
