import { describe, expect, it, vi } from 'vitest';
import { analyzeImportRows, isMapsPlaceUrl, parsePastedTableText, suggestColumnMapping } from './importService';
import { MENOUFIA_REAL_ESTATE_LEADS } from './menoufiaRealEstateLeads';
import { buildMenoufiaVenuesImport } from './menoufiaVenuesImport';
import { MENOUFIA_TRAVEL_LEADS_TSV } from './menoufiaTravelLeads';
import { MENOUFIA_VENUES_LEADS_TSV } from './menoufiaVenuesLeads';
import type { ReferenceDataBundle } from '../crm/types';

vi.mock('@aqar/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@aqar/api-client')>();
  return {
    ...actual,
    collection: vi.fn(() => ({})),
    getDocs: vi.fn(async () => ({ docs: [] })),
    limit: vi.fn(),
    orderBy: vi.fn(),
    query: vi.fn(() => ({})),
  };
});

vi.mock('./importLocation', () => ({
  inferWritableImportLocation: vi.fn((location: unknown) => location),
}));

describe('Menoufia import presets', () => {
  it('maps the unit and verification status and identifies Maps links as evidence', () => {
    const headers = ['الاسم', 'النوع', 'العنوان', 'الوحدة', 'القسم/الحي', 'الهاتف', 'الموقع/فيسبوك', 'التقييم', 'عدد المراجعات', 'حالة التوثيق', 'المصدر', 'التاريخ', 'ملاحظات'];
    const mapping = suggestColumnMapping(headers);
    expect(mapping['الوحدة']).toBe('regionLabel');
    expect(mapping['القسم/الحي']).toBe('ignore');
    expect(mapping['حالة التوثيق']).toBe('verificationStatus');
    expect(mapping['المصدر']).toBe('sourceLabel');
    for (const line of MENOUFIA_REAL_ESTATE_LEADS) {
      const row = line.split('\t');
      expect(isMapsPlaceUrl(row[6])).toBe(true);
      expect(row[6]).toBe(row[10]);
    }
  });

  it('carries the mapped unit, evidence URL and verification status through import analysis', async () => {
    const headers = ['الاسم', 'النوع', 'العنوان', 'الوحدة', 'القسم/الحي', 'الهاتف', 'الموقع/فيسبوك', 'التقييم', 'عدد المراجعات', 'حالة التوثيق', 'المصدر', 'التاريخ', 'ملاحظات'];
    const row = MENOUFIA_REAL_ESTATE_LEADS.find((line) => line.split('\t')[9] === 'verified');
    expect(row).toBeDefined();
    const parsed = await parsePastedTableText(`${headers.join('\t')}\n${row}`);
    const mapping = suggestColumnMapping(parsed.headers);
    const refs = {
      sectors: [],
      countries: [{ id: 'egypt', callingCode: '+20' }],
      regions: [],
      pipelineStages: [],
      sources: [],
      tags: [],
    } as unknown as ReferenceDataBundle;

    const analyzed = await analyzeImportRows(
      'menoufia-test-workspace',
      parsed.rows,
      mapping,
      { sectorId: 'real_estate', countryId: 'egypt' },
      refs,
    );

    expect(analyzed).toHaveLength(1);
    expect(analyzed[0]?.regionLabel).toBe(row?.split('\t')[3]);
    expect(analyzed[0]?.website).toBeNull();
    expect(analyzed[0]?.notes).toContain('حالة التوثيق: verified');
  });

  it('keeps shared travel records out of the venue preset', () => {
    const travelNames = new Set(MENOUFIA_TRAVEL_LEADS_TSV.split('\n').slice(1).map((line) => line.split('\t')[0]));
    const original = MENOUFIA_VENUES_LEADS_TSV.split('\n').slice(1);
    const imported = buildMenoufiaVenuesImport().split('\n').slice(1);
    for (const name of ['بلو مون للسياحة', 'ماونتن ترافيل']) {
      expect(travelNames.has(name)).toBe(true);
      expect(original.some((line) => line.split('\t')[0] === name)).toBe(true);
      expect(imported.some((line) => line.split('\t')[0] === name)).toBe(false);
    }
  });
});
