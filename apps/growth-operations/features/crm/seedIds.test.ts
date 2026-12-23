import { describe, expect, it } from 'vitest';
import { seedDocumentId } from './seedService';

/**
 * Seed rows must be unique per workspace.
 *
 * `crm.*` primary keys are `id` alone and `api/_lib/db.ts` refuses an insert whose id another
 * workspace owns (`WORKSPACE_CONFLICT`), so a shared constant id lets the first workspace to seed
 * take ownership of `sec_hotels` and stops every later workspace from finishing its bootstrap.
 * Before this change the seeder wrote the bare ids and the second workspace failed on the first
 * batch. These are the id shapes the six seeded collections use.
 */
const SEED_BASE_IDS = [
  'sec_hotels',
  'sec_real_estate',
  'ctr_eg',
  'ctr_sa',
  'eg_gov_cairo',
  'eg_city_new_cairo',
  'stg_hotels_new',
  'src_import',
  'tag_chain',
];

describe('seed document ids are per workspace', () => {
  it('gives two workspaces disjoint ids for every seeded collection', () => {
    const first = new Set(SEED_BASE_IDS.map((id) => seedDocumentId('workspace-a', id)));
    const second = SEED_BASE_IDS.map((id) => seedDocumentId('workspace-b', id));
    for (const id of second) expect(first.has(id)).toBe(false);
    expect(new Set(second).size).toBe(second.length);
  });

  it('never writes a bare seed id', () => {
    for (const id of SEED_BASE_IDS) {
      const qualified = seedDocumentId('workspace-a', id);
      expect(qualified).not.toBe(id);
      expect(qualified.endsWith(`_${id}`)).toBe(true);
    }
  });
});
