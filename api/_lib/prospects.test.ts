import { describe, expect, it } from 'vitest';
import { opportunityScore,
  PROSPECT_BUCKETS,
  PROSPECT_BUCKET_ORDER,
  allStageCodes,
  bucketOf,
  prospectSetStage,
  prospectWhere,
  type Filters,
} from './prospects';

/**
 * The four states he thinks in, over the eight stage codes the data already holds. These tests pin
 * the mapping, because a silent change here would move his records between states without anyone
 * seeing it.
 */
describe('the prospect buckets', () => {
  it('covers every stage code exactly once', () => {
    const codes = allStageCodes();
    expect(codes.sort()).toEqual(
      ['contacted', 'deferred', 'lost', 'negotiation', 'new', 'proposal_demo', 'qualified', 'won'].sort(),
    );
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('puts each code in the bucket he named', () => {
    expect(bucketOf('new')).toBe('likely');
    for (const code of ['contacted', 'qualified', 'proposal_demo', 'negotiation']) {
      expect(bucketOf(code)).toBe('responded');
    }
    expect(bucketOf('won')).toBe('implemented');
    expect(bucketOf('lost')).toBe('excluded');
    expect(bucketOf('deferred')).toBe('excluded');
  });

  it('has no bucket for a code it does not own', () => {
    expect(bucketOf('something_else')).toBeNull();
    expect(bucketOf(null)).toBeNull();
  });

  it('keeps the order he reads them in', () => {
    expect(PROSPECT_BUCKET_ORDER).toEqual(['likely', 'responded', 'implemented', 'excluded']);
    expect(Object.keys(PROSPECT_BUCKETS)).toHaveLength(4);
  });
});

describe('moving a prospect', () => {
  it('refuses a stage that is not one of the eight before touching the database', async () => {
    const result = await prospectSetStage({ uid: 'workspace-1' } as never, {
      companyId: 'company-1',
      stageCode: 'invented_stage',
    });
    expect(result.status).toBe(400);
    expect((result.body as { code: string }).code).toBe('bad_stage');
  });

  it('refuses a move with no company named', async () => {
    const result = await prospectSetStage({ uid: 'workspace-1' } as never, { stageCode: 'won' });
    expect(result.status).toBe(400);
    expect((result.body as { code: string }).code).toBe('no_company');
  });
});

/**
 * The count beside an option has to be the count of the rows that picking it returns, so each facet
 * is read under every filter except its own dimension. These pin the clause and its parameter
 * numbering, which is the part that breaks silently when a dimension is skipped.
 */
describe('the facet where clause', () => {
  const filters: Filters = {
    bucket: 'likely',
    governorateId: 'eg_gov_red_sea',
    sourceId: 'src_google_maps',
    website: 'yes',
    lastContact: 'never',
    search: 'فندق',
  };

  it('carries every active filter for the list itself', () => {
    const { sql, params } = prospectWhere({ uid: 'workspace-1' } as never, filters);
    expect(params[0]).toBe('workspace-1');
    expect(sql).toContain('c.governorate_id = $3');
    expect(sql).toContain('c.source_id = $4');
    expect(sql).toContain('c.last_contact_at is null');
    expect(params).toHaveLength(5);
  });

  it('drops only its own dimension for a facet', () => {
    const { sql, params } = prospectWhere({ uid: 'workspace-1' } as never, filters, 'governorateId');
    expect(sql).not.toContain('c.governorate_id');
    expect(sql).toContain('c.source_id = $3');
    expect(params).toHaveLength(4);
  });

  it('numbers every parameter it keeps', () => {
    const { sql, params } = prospectWhere({ uid: 'workspace-1' } as never, filters, 'sourceId');
    const referenced = [...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
    expect(Math.max(...referenced)).toBe(params.length);
    expect(new Set(referenced).size).toBe(params.length);
  });

  it('passes an identifier through as stored instead of trimming it', () => {
    const { params } = prospectWhere({ uid: 'workspace-1' } as never, {
      ...filters,
      governorateId: 'eg_gov_red_sea ',
      search: '',
    });
    expect(params[2]).toBe('eg_gov_red_sea ');
  });
});

describe('opportunityScore', () => {
  it('puts the work that waits before the share that needs a site', () => {
    const big = opportunityScore({ total: 200, need: 100, ready: 80 }, 80);
    const small = opportunityScore({ total: 1, need: 1, ready: 1 }, 80);
    expect(big).toBe(80);
    expect(small).toBe(41);
  });

  it('is zero where nobody is left to call', () => {
    expect(opportunityScore({ total: 10, need: 10, ready: 0 }, 0)).toBe(0);
  });
});
