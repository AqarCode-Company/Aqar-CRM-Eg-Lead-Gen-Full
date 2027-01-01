import { describe, expect, it } from 'vitest';
import { isMapsPlaceUrl, suggestColumnMapping } from './importService';
import { MENOUFIA_REAL_ESTATE_LEADS } from './menoufiaRealEstateLeads';
import { buildMenoufiaVenuesImport } from './menoufiaVenuesImport';
import { MENOUFIA_TRAVEL_LEADS_TSV } from './menoufiaTravelLeads';
import { MENOUFIA_VENUES_LEADS_TSV } from './menoufiaVenuesLeads';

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
