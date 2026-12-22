import { describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { mapCoverageRow, runCompetitorCoverage } from './db.js';

const admin = { uid: 'workspace-1', email: 'admin@example.com', emailVerified: true };

/** A pool that answers the workspace bootstrap and hands back the rows a real query would return. */
function fakePool(coverageRows: Record<string, unknown>[]) {
  const queries: Array<{ text: string; values: unknown[] }> = [];
  const pool = {
    query: async (text: string, values: unknown[] = []) => {
      queries.push({ text, values });
      return { rows: text.includes('crm.competitor_services') ? coverageRows : [] };
    },
  } as unknown as Pool;
  return { pool, queries };
}

/**
 * The app refuses a capability finding it cannot trace, so the endpoint has to carry the source
 * records, not only the counts. These assert the two halves that make that possible: the query
 * reaches the evidence table, and the handler puts what it found on the wire.
 */
describe('the capability coverage endpoint', () => {
  it('sends the source records behind each count', async () => {
    const { pool, queries } = fakePool([
      { capability: 'online-payment', yes_count: '0', partial_count: '1', no_count: '4', unknown_count: '2', total: '7', evidence_ids: ['evidence-a', 'evidence-b'] },
    ]);

    const result = await runCompetitorCoverage(admin, pool);
    const coverage = queries.find((entry) => entry.text.includes('crm.competitor_services'));

    expect(coverage?.text).toContain('crm.competitor_evidence_links');
    expect(coverage?.text).toContain('evidence_ids');
    expect(coverage?.values).toEqual(['workspace-1']);
    expect(result.status).toBe(200);
    expect((result.body as { capabilities: Array<Record<string, unknown>> }).capabilities[0]).toMatchObject({
      capability: 'online-payment',
      total: 7,
      evidenceSourceIds: ['evidence-a', 'evidence-b'],
    });
  });

  it('sends an empty list, never a missing field, when nothing links to the count', async () => {
    const { pool } = fakePool([
      { capability: 'online-payment', yes_count: '0', partial_count: '0', no_count: '4', unknown_count: '2', total: '6', evidence_ids: [] },
    ]);

    const result = await runCompetitorCoverage(admin, pool);
    const row = (result.body as { capabilities: Array<Record<string, unknown>> }).capabilities[0];
    if (!row) throw new Error('the endpoint returned no coverage row');

    expect(Object.keys(row)).toContain('evidenceSourceIds');
    expect(row.evidenceSourceIds).toEqual([]);
  });

  it('drops ids that are not usable references', () => {
    expect(mapCoverageRow({ capability: 'x', evidence_ids: ['evidence-a', '', '   ', null, 7] }).evidenceSourceIds).toEqual(['evidence-a']);
    expect(mapCoverageRow({ capability: 'x' }).evidenceSourceIds).toEqual([]);
  });
});

describe('the coverage query and the links an import writes', () => {
  it('counts the competitor-level link an import leaves, as well as the service-level one', async () => {
    const { pool, queries } = fakePool([]);
    await runCompetitorCoverage(admin, pool);
    const coverage = queries.find((entry) => entry.text.includes('crm.competitor_services'));

    // The import links the row's source to the competitor; without the competitor branch of this
    // join, every imported capability comes back untraceable and its finding is dropped.
    expect(coverage?.text).toContain("e.entity_type = 'service'");
    expect(coverage?.text).toContain("e.entity_type = 'competitor'");
    // Every linked source, including direct service links, must belong to the link's workspace.
    expect(coverage?.text).toContain('join crm.evidence_sources src');
    expect(coverage?.text).toContain('src.workspace_id = e.workspace_id');
    // Legacy competitor links only support the service row when the URL is the one it recorded.
    expect(coverage?.text).toContain('src.url = s.source_url');
    // A link that names a capability supports that capability only.
    expect(coverage?.text).toContain('e.capability_key = f.key');
  });
});
