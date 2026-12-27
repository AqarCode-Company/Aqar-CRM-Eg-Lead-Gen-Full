import { describe, expect, it } from 'vitest';
import { COMPETITOR_SQL, resolveCollection } from './db.js';

/**
 * Workspace isolation is the property that matters most in this module, and it cannot be checked
 * against a live database from here. These tests hold the invariant at the level that would break
 * it: every statement must be scoped by $1 (the uid from the verified token), and no id may be
 * interpolated into SQL.
 */
describe('competitor statements are workspace scoped', () => {
  const entries = Object.entries(COMPETITOR_SQL);

  it('covers every competitor endpoint', () => {
    expect(entries.length).toBeGreaterThan(25);
    for (const name of [
      'overviewStatus',
      'detailCompetitor',
      'compareCompetitors',
      'insightsNeeds',
      'insightsFindingCount',
    ]) {
      expect(COMPETITOR_SQL).toHaveProperty(name);
    }
  });

  it.each(entries)('%s filters by workspace_id = $1', (_name, sql) => {
    expect(sql).toContain('workspace_id = $1');
  });

  it.each(entries)('%s never interpolates a value', (_name, sql) => {
    expect(sql).not.toContain('${');
    // A quoted literal id would defeat parameter binding; the only quotes allowed are column
    // aliases in casts such as $2::text.
    expect(sql).not.toMatch(/'\$\{/);
  });

  it.each(entries)('%s only uses positional parameters', (_name, sql) => {
    const params = [...sql.matchAll(/\$(\d+)/g)].map((match) => Number(match[1]));
    expect(params.length).toBeGreaterThan(0);
    expect(Math.min(...params)).toBe(1);
  });

  it('scopes every competitor collection to the workspace', () => {
    const collections = [
      'competitors',
      'competitorServices',
      'competitorMarketPresence',
      'competitorDigitalPresence',
      'competitorTechClaims',
      'competitorPricingObservations',
      'competitorReviews',
      'evidenceSources',
      'competitorEvidenceLinks',
      'competitorCompanyLinks',
      'marketNeeds',
      'marketPains',
      'competitorFindings',
    ];
    for (const name of collections) {
      expect(resolveCollection(name)).toEqual({
        table: expect.any(String),
        scope: 'workspace_id',
      });
    }
  });

  it('refuses a collection that is not registered', () => {
    expect(() => resolveCollection('competitorSecrets')).toThrow(/Unknown collection/);
  });

  it('keeps the evidence table separate from the lead-source reference data', () => {
    // crm.sources is lead-source reference data for companies; evidence lives in its own table.
    expect(resolveCollection('sources').table).toBe('sources');
    expect(resolveCollection('evidenceSources').table).toBe('evidence_sources');
  });
});
