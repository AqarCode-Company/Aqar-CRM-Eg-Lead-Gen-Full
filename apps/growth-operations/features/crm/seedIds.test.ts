import { describe, expect, it } from 'vitest';
import { CURRENT_SEED_VERSION, SEED_SECTORS, seedDocumentId } from './seedService';
import { inferLocationHierarchy, qualifierForCountry } from './location';
import type { Region } from './types';

/**
 * Seed rows must be unique per workspace.
 *
 * `crm.*` primary keys are `id` alone and `api/_lib/db.ts` refuses an insert whose id another
 * workspace owns (`WORKSPACE_CONFLICT`), so a shared constant id lets the first workspace to seed
 * take ownership of `sec_hotels` and stops every later workspace from finishing its bootstrap.
 * `db/migrations/0039_tenant_seed_ids.sql` rewrote the rows seeded before this change into the
 * `<workspace_id>_<seed_id>` shape, and the seeder writes that shape from here on.
 */
const SEED_BASE_IDS = [
  'sec_hotels',
  'sec_real_estate',
  'sec_venues_events',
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

describe('location qualifier', () => {
  it('prefixes a rule id with the workspace the country belongs to', () => {
    const qualify = qualifierForCountry('ws-1_ctr_eg');
    expect(qualify('eg_gov_cairo')).toBe('ws-1_eg_gov_cairo');
    expect(qualify('eg_city_abdeen')).toBe('ws-1_eg_city_abdeen');
  });

  it('leaves a bare country id alone, so pre-migration rows still resolve', () => {
    const qualify = qualifierForCountry('ctr_eg');
    expect(qualify('eg_gov_cairo')).toBe('eg_gov_cairo');
    expect(qualifierForCountry(null)('eg_gov_cairo')).toBe('eg_gov_cairo');
    expect(qualifierForCountry(undefined)('eg_gov_cairo')).toBe('eg_gov_cairo');
  });
});

/**
 * The bug this guards: a seeded workspace holds qualified region rows, so inference that returns
 * bare rule ids points at rows that do not exist there. The ids below are the ones the seeder
 * writes for workspace `ws`, and the assertion is that inference lands on them.
 */
const QUALIFIED_REGIONS: [Region, Region] = [
  {
    id: 'ws_eg_gov_cairo',
    ownerId: 'ws',
    countryId: 'ws_ctr_eg',
    parentId: null,
    level: 'governorate',
    nameAr: 'القاهرة',
    nameEn: 'Cairo',
    normalizedName: 'القاهرة',
    isActive: true,
    createdAt: null,
    updatedAt: null,
  },
  {
    id: 'ws_eg_city_abdeen',
    ownerId: 'ws',
    countryId: 'ws_ctr_eg',
    parentId: 'ws_eg_gov_cairo',
    level: 'city',
    nameAr: 'عابدين',
    nameEn: 'Abdeen',
    normalizedName: 'عابدين',
    isActive: true,
    createdAt: null,
    updatedAt: null,
  },
];

describe('inference on a seeded workspace', () => {
  it('returns ids that exist in the workspace, not the bare rule ids', () => {
    const inferred = inferLocationHierarchy(
      { countryId: 'ws_ctr_eg', regionLabel: 'عابدين', address: '٨ جواد حسني، عابدين' },
      QUALIFIED_REGIONS,
      qualifierForCountry('ws_ctr_eg'),
    );

    expect(inferred.governorateId).toBe('ws_eg_gov_cairo');
    expect(inferred.cityId).toBe('ws_eg_city_abdeen');
    const ids = new Set(QUALIFIED_REGIONS.map((r) => r.id));
    expect(ids.has(inferred.governorateId as string)).toBe(true);
    expect(ids.has(inferred.cityId as string)).toBe(true);
  });

  it('still resolves a workspace seeded before the migration, whose country id is bare', () => {
    const bareRegions: Region[] = [
      { ...QUALIFIED_REGIONS[0], id: 'eg_gov_cairo', countryId: 'ctr_eg' },
      { ...QUALIFIED_REGIONS[1], id: 'eg_city_abdeen', countryId: 'ctr_eg', parentId: 'eg_gov_cairo' },
    ];

    const inferred = inferLocationHierarchy(
      { countryId: 'ctr_eg', regionLabel: 'عابدين', address: null },
      bareRegions,
      qualifierForCountry('ctr_eg'),
    );

    expect(inferred.governorateId).toBe('eg_gov_cairo');
    expect(inferred.cityId).toBe('eg_city_abdeen');
  });
});

describe('venues and events seed sector', () => {
  it('adds a workspace-seeded sector and advances the seed version for existing workspaces', () => {
    expect(CURRENT_SEED_VERSION).toBe(3);
    expect(SEED_SECTORS.find((sector) => sector.code === 'venues_events')).toMatchObject({
      id: 'sec_venues_events',
      nameAr: 'الوجهات والفعاليات',
      nameEn: 'Venues & Events',
      sortOrder: 7,
    });
    expect(new Set(SEED_SECTORS.map((sector) => sector.code)).size).toBe(SEED_SECTORS.length);
  });
});
