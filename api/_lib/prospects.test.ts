import { describe, expect, it } from 'vitest';
import { PROSPECT_BUCKETS, PROSPECT_BUCKET_ORDER, allStageCodes, bucketOf, prospectSetStage } from './prospects';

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
