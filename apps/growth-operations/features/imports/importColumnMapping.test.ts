import { describe, expect, it } from 'vitest';
import { extractMapsPlaceUrl, mapsPlaceEvidenceNote, suggestColumnMapping } from './importService';

describe('CRM import geographic column mapping', () => {
  it('keeps both the administrative unit and district columns for location inference', () => {
    const mapping = suggestColumnMapping(['الاسم', 'الوحدة', 'القسم/الحي', 'العنوان']);

    expect(mapping['الوحدة']).toBe('regionLabel');
    expect(mapping['القسم/الحي']).toBe('regionLabel');
    expect(mapping['الاسم']).toBe('nameAr');
    expect(mapping['العنوان']).toBe('address');
  });

  it('keeps composite locality columns together without allowing duplicate phone mappings', () => {
    const mapping = suggestColumnMapping([
      'الاسم',
      'المنطقة/الحي',
      'القسم/الحي',
      'التليفون',
      'الهاتف',
    ]);

    expect(mapping['المنطقة/الحي']).toBe('regionLabel');
    expect(mapping['القسم/الحي']).toBe('regionLabel');
    expect(mapping['التليفون']).toBe('phone');
    expect(mapping['الهاتف']).toBe('ignore');
  });
  it('preserves a Maps place URL in audit notes when the source label omits the URL', () => {
    const mapsUrl = 'https://www.google.com/maps/place/Example';
    expect(mapsPlaceEvidenceNote(mapsUrl, null, 'خرائط جوجل — بحث بالوحدة · 31 ديسمبر 2026')).toContain(mapsUrl);
    expect(mapsPlaceEvidenceNote(mapsUrl, null, `خرائط جوجل · ${mapsUrl}`)).toBeNull();
    expect(mapsPlaceEvidenceNote(null, null, 'خرائط جوجل', `صفحة خرائط جوجل: ${mapsUrl}`)).toContain(mapsUrl);
    expect(extractMapsPlaceUrl(`صفحة خرائط جوجل: ${mapsUrl}`)).toBe(mapsUrl);
    expect(mapsPlaceEvidenceNote('https://example.com', null, 'official website')).toBeNull();
  });

});
