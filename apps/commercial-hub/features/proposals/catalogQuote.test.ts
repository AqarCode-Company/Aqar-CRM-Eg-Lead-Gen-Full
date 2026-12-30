import { describe, expect, it } from 'vitest';
import type { NativeCommercialEntry } from '@aqar/contracts/commercial-catalog';
import { buildCatalogQuote } from './catalogQuote';

const entries: NativeCommercialEntry[] = [
  { id: 'setup', kind: 'service', sourceId: null, nameAr: 'إعداد', nameEn: 'Setup', priceEgp: 100, unit: 'per_project' },
  { id: 'support', kind: 'package', sourceId: null, nameAr: 'دعم', nameEn: 'Support', priceEgp: 25, unit: 'per_month' },
];
describe('native catalog quote', () => {
  it('keeps recurring charges separate and uses the selected language', () => {
    expect(buildCatalogQuote(entries, 'ar', { kind: 'percent', value: 10, reason: 'سبب', actor: 'اسم' })).toMatchObject({
      subtotal: 100, total: 90, monthlyTotal: 25, lines: [{ label: 'إعداد', kind: 'tier' }, { label: 'دعم', kind: 'catalog' }],
    });
  });
  it('rejects duplicates and excessive discounts', () => {
    expect(() => buildCatalogQuote([entries[0]!, entries[0]!], 'en', null)).toThrow();
    expect(() => buildCatalogQuote(entries, 'en', { kind: 'amount', value: 101, reason: 'r', actor: 'a' })).toThrow();
  });
});
