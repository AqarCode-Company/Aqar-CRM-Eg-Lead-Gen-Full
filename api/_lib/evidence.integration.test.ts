import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * The evidence library against a real PostgreSQL.
 *
 * The statements this module sends are the ones tested here: a recorded source, a citation, a
 * withdrawn citation and the page that reads them, each called through the exported handler rather
 * than through a recording pool. What a mock cannot show is what these tests exist for - that the
 * audit row lands in the same statement as the write it explains, that a citation cannot cross a
 * workspace boundary, and that the url is the identity of a source.
 */
const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('evidence library (PostgreSQL)', () => {
  const wsA = `evidence-a-${randomUUID()}`;
  const wsB = `evidence-b-${randomUUID()}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let evidence: typeof import('./evidence');
  const competitorId = randomUUID();
  const needId = randomUUID();
  const foreignCompetitorId = randomUUID();

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    evidence = await import('./evidence');
    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)',
      [wsA, userA.email, wsB, userB.email],
    );
    await pool.query(
      `insert into crm.competitors (id, workspace_id, display_name, name_en, normalized_name)
       values ($1, $2, 'Acme Local', 'Acme Local', 'acme local'),
              ($3, $4, 'Other Workspace', 'Other Workspace', 'other workspace')`,
      [competitorId, wsA, foreignCompetitorId, wsB],
    );
    await pool.query(
      `insert into crm.market_needs (id, workspace_id, need) values ($1, $2, 'A booking flow in Arabic')`,
      [needId, wsA],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[wsA, wsB]]);
      await (await import('./db')).closeDbPool();
    }
  });

  it('records a source once per url and writes its audit row in the same statement', async () => {
    const first = await evidence.evidenceSourceSave(userA, {
      url: 'https://acme.example/pricing',
      title: 'Acme pricing',
      publisher: 'Acme',
      sourceType: 'competitor_page',
    });
    expect(first.status).toBe(200);
    const sourceId = (first.body as { source: { id: string } }).source.id;

    const again = await evidence.evidenceSourceSave(userA, {
      url: 'https://acme.example/pricing',
      title: 'Acme pricing 2026',
    });
    expect(again.status).toBe(200);
    expect((again.body as { source: { id: string } }).source.id).toBe(sourceId);

    const rows = await pool.query('select count(*)::int as count from crm.evidence_sources where workspace_id = $1', [wsA]);
    expect(rows.rows[0].count).toBe(1);

    const audits = await pool.query(
      `select action, entity, entity_id, new_values from crm.audit_logs
        where workspace_id = $1 and entity = 'evidence_sources' order by created_at`,
      [wsA],
    );
    expect(audits.rowCount).toBe(2);
    expect(audits.rows[0]).toMatchObject({ action: 'evidence_source_save', entity_id: sourceId });
    expect((audits.rows[1].new_values as { title: string }).title).toBe('Acme pricing 2026');
  });

  it('refuses a malformed url and a malformed date instead of writing them', async () => {
    const badUrl = await evidence.evidenceSourceSave(userA, { url: 'acme.example/no-scheme' });
    expect(badUrl.status).toBe(400);
    const badDate = await evidence.evidenceSourceSave(userA, {
      url: 'https://acme.example/blog',
      fetchedAt: 'not-a-date',
    });
    expect(badDate.status).toBe(400);
    const rows = await pool.query('select count(*)::int as count from crm.evidence_sources where workspace_id = $1', [wsA]);
    expect(rows.rows[0].count).toBe(1);
  });

  it('cites a source against a record in the same workspace, once, with one audit row', async () => {
    const source = await pool.query<{ id: string }>(
      'select id from crm.evidence_sources where workspace_id = $1 limit 1',
      [wsA],
    );
    const sourceId = source.rows[0].id;

    const cited = await evidence.evidenceLinkSave(userA, {
      sourceId,
      entityType: 'need',
      entityId: needId,
    });
    expect(cited.status).toBe(200);
    expect((cited.body as { alreadyLinked: boolean }).alreadyLinked).toBe(false);

    const repeat = await evidence.evidenceLinkSave(userA, {
      sourceId,
      entityType: 'need',
      entityId: needId,
    });
    expect(repeat.status).toBe(200);
    expect((repeat.body as { alreadyLinked: boolean }).alreadyLinked).toBe(true);

    const links = await pool.query(
      'select count(*)::int as count from crm.competitor_evidence_links where workspace_id = $1',
      [wsA],
    );
    expect(links.rows[0].count).toBe(1);

    const audits = await pool.query(
      `select count(*)::int as count from crm.audit_logs
        where workspace_id = $1 and entity = 'competitor_evidence_links' and action = 'evidence_link_save'`,
      [wsA],
    );
    expect(audits.rows[0].count).toBe(1);
  });

  it('refuses a citation that crosses a workspace boundary', async () => {
    const source = await pool.query<{ id: string }>(
      'select id from crm.evidence_sources where workspace_id = $1 limit 1',
      [wsA],
    );
    const sourceId = source.rows[0].id;

    const foreignRecord = await evidence.evidenceLinkSave(userA, {
      sourceId,
      entityType: 'competitor',
      entityId: foreignCompetitorId,
    });
    expect(foreignRecord.status).toBe(400);
    expect((foreignRecord.body as { code: string }).code).toBe('unknown_entity');

    const foreignSource = await evidence.evidenceSourceSave(userB, { url: 'https://other.example/pricing' });
    const foreignSourceId = (foreignSource.body as { source: { id: string } }).source.id;
    const crossSource = await evidence.evidenceLinkSave(userA, {
      sourceId: foreignSourceId,
      entityType: 'competitor',
      entityId: competitorId,
    });
    expect(crossSource.status).toBe(400);
    expect((crossSource.body as { code: string }).code).toBe('unknown_source');
  });

  it('refuses a capability key on anything but a service', async () => {
    const source = await pool.query<{ id: string }>(
      'select id from crm.evidence_sources where workspace_id = $1 limit 1',
      [wsA],
    );
    const refused = await evidence.evidenceLinkSave(userA, {
      sourceId: source.rows[0].id,
      entityType: 'need',
      entityId: needId,
      capabilityKey: 'booking',
    });
    expect(refused.status).toBe(400);
    expect((refused.body as { code: string }).code).toBe('capability_not_applicable');
  });

  it('serves the page with the label of the record each citation supports', async () => {
    const page = await evidence.evidenceLibraryPage(userA, {});
    expect(page.status).toBe(200);
    const body = page.body as {
      sources: Array<{ url: string; citationCount: number; citations: Array<{ label: string | null; entityType: string }> }>;
      summary: { sources: number; links: number; uncitedSources: number; byEntityType: Record<string, number> };
    };
    expect(body.summary.sources).toBe(1);
    expect(body.summary.links).toBe(1);
    expect(body.summary.uncitedSources).toBe(0);
    expect(body.summary.byEntityType.need).toBe(1);
    expect(body.sources[0].citationCount).toBe(1);
    expect(body.sources[0].citations[0]).toMatchObject({ entityType: 'need', label: 'A booking flow in Arabic' });

    const narrowed = await evidence.evidenceLibraryPage(userA, { entityType: 'competitor' });
    expect((narrowed.body as { sources: unknown[] }).sources).toHaveLength(0);

    const otherWorkspace = await evidence.evidenceLibraryPage(userB, {});
    expect((otherWorkspace.body as { sources: Array<{ url: string }> }).sources.map((row) => row.url)).toEqual([
      'https://other.example/pricing',
    ]);
  });

  it('withdraws a citation, keeps both records, and records what it removed', async () => {
    const link = await pool.query<{ id: string }>(
      'select id from crm.competitor_evidence_links where workspace_id = $1 limit 1',
      [wsA],
    );
    const removed = await evidence.evidenceLinkDelete(userA, { id: link.rows[0].id });
    expect(removed.status).toBe(200);

    const links = await pool.query('select count(*)::int as count from crm.competitor_evidence_links where workspace_id = $1', [wsA]);
    expect(links.rows[0].count).toBe(0);
    const sources = await pool.query('select count(*)::int as count from crm.evidence_sources where workspace_id = $1', [wsA]);
    expect(sources.rows[0].count).toBe(1);
    const needs = await pool.query('select count(*)::int as count from crm.market_needs where workspace_id = $1', [wsA]);
    expect(needs.rows[0].count).toBe(1);

    const audit = await pool.query(
      `select previous_values, new_values from crm.audit_logs
        where workspace_id = $1 and action = 'evidence_link_delete'`,
      [wsA],
    );
    expect(audit.rowCount).toBe(1);
    expect((audit.rows[0].previous_values as { entityType: string }).entityType).toBe('need');
    expect(audit.rows[0].new_values).toBeNull();
  });

  it('refuses a demo workspace', async () => {
    await pool.query('update crm.workspaces set is_demo = true where id = $1', [wsB]);
    const refused = await evidence.evidenceSourceSave(userB, { url: 'https://other.example/new' });
    expect(refused.status).toBe(403);
    await pool.query('update crm.workspaces set is_demo = false where id = $1', [wsB]);
  });
});
