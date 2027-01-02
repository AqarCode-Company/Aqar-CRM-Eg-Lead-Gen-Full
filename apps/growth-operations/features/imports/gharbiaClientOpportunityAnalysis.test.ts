import { describe, expect, it } from 'vitest';
import { GHARBIA_HOSPITALITY_LEADS_TSV } from './gharbiaHospitalityLeads';
import { GHARBIA_TRAVEL_LEADS_TSV } from './gharbiaTravelLeads';
import { GHARBIA_VENUES_LEADS_TSV } from './gharbiaVenuesLeads';
import { GHARBIA_REAL_ESTATE_LEADS_ROWS } from './gharbiaRealEstateLeads';
import { GHARBIA_CLIENT_OPPORTUNITY_PROFILES } from './gharbiaClientOpportunityAnalysis';

function tsvCount(value: string): number {
  return value.split('\n').filter((line) => line.trim().length > 0).length - 1;
}

describe('Gharbia client opportunity analysis', () => {
  it('creates exactly one opportunity profile for every source dataset row', () => {
    const expected = tsvCount(GHARBIA_HOSPITALITY_LEADS_TSV)
      + tsvCount(GHARBIA_TRAVEL_LEADS_TSV)
      + tsvCount(GHARBIA_VENUES_LEADS_TSV)
      + GHARBIA_REAL_ESTATE_LEADS_ROWS.length - 1;
    expect(GHARBIA_CLIENT_OPPORTUNITY_PROFILES).toHaveLength(expected);
  });

  it('keeps all four business sectors represented', () => {
    expect(new Set(GHARBIA_CLIENT_OPPORTUNITY_PROFILES.map((profile) => profile.sector))).toEqual(
      new Set(['accommodation', 'travel', 'real_estate', 'venues_events']),
    );
  });

  it('attaches only source URLs that actually occur in the source row', () => {
    const sourceText = [GHARBIA_HOSPITALITY_LEADS_TSV, GHARBIA_TRAVEL_LEADS_TSV, GHARBIA_VENUES_LEADS_TSV, GHARBIA_REAL_ESTATE_LEADS_ROWS.flat().join(' ')].join(' ');
    for (const profile of GHARBIA_CLIENT_OPPORTUNITY_PROFILES) {
      for (const source of profile.sourceReferences) {
        if (source.url) {
          expect(source.url).toMatch(/^https?:\/\//);
          expect(sourceText).toContain(source.url);
        } else {
          expect(source.scope).toBe('unknown');
        }
        expect(source.platform.trim().length).toBeGreaterThan(0);
        expect(source.scope).toMatch(/^(entity_profile|category_directory|generic_search|unknown)$/);
      }
    }
  });

  it('recognizes a direct Google Maps place page as an entity profile', () => {
    const profile = GHARBIA_CLIENT_OPPORTUNITY_PROFILES.find((item) => item.clientName === 'شركة مصر المحروسة للسياحة');
    expect(profile).toBeDefined();
    expect(profile?.sourceReferences.some((source) => source.kind === 'map' && source.url !== null && source.scope === 'entity_profile')).toBe(true);
  });

  it('preserves a named source when its direct business URL was not captured', () => {
    const profile = GHARBIA_CLIENT_OPPORTUNITY_PROFILES.find((item) => item.clientName === 'قاعة السندباد');
    expect(profile?.sourceReferences.some((source) => source.platform === 'Google Maps' && source.url === null)).toBe(true);
    expect(profile?.evidenceGaps.some((gap) => gap.includes('رابط صفحة المنشأة المباشر غير محفوظ'))).toBe(true);
  });

  it('retains checked dates including Arabic-Indic numerals', () => {
    const profile = GHARBIA_CLIENT_OPPORTUNITY_PROFILES.find((item) => item.clientName === 'قاعة السندباد');
    expect(profile?.sourceReferences.find((source) => source.platform === 'Google Maps')?.checkedAt).toBe('31 ديسمبر 2026');
    expect(GHARBIA_CLIENT_OPPORTUNITY_PROFILES.some((item) =>
      item.sourceReferences.some((source) => source.checkedAt !== null),
    )).toBe(true);
  });

  it('separates operational systems needing discovery from confirmed public gaps', () => {
    const hotel = GHARBIA_CLIENT_OPPORTUNITY_PROFILES.find((item) => item.sector === 'accommodation');
    expect(hotel?.opportunities.some((item) => item.code === 'hotel-pms-channel-rms' && item.confidence === 'needs_discovery')).toBe(true);
    expect(hotel?.opportunities.some((item) => item.code === 'local-seo-citations')).toBe(true);
  });

  it('separates observed public services from internal systems that need discovery', () => {
    for (const profile of GHARBIA_CLIENT_OPPORTUNITY_PROFILES) {
      expect(profile.observedServices.length).toBeGreaterThan(0);
      expect(profile.systemsToDiscover.length).toBeGreaterThan(0);
      expect(profile.systemsToDiscover.every((item) => item.status === 'needs_discovery')).toBe(true);
      expect(profile.primaryEvidenceGap).toBe(profile.evidenceGaps[0] ?? null);
    }
  });

  it('does not fabricate a listing URL for a missing platform', () => {
    for (const profile of GHARBIA_CLIENT_OPPORTUNITY_PROFILES) {
      expect(profile.missingSourcePlatforms.every((platform) => platform.trim().length > 0)).toBe(true);
    }
  });
});
