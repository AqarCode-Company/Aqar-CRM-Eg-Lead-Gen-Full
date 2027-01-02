import { describe, expect, it } from 'vitest';
import { suggestColumnMapping } from './importService';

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
});
