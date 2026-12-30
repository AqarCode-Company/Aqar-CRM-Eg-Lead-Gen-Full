import { describe, expect, it } from 'vitest';
import { catalogIdsFromQuote } from './commercialCatalog.js';
import type { QuoteSnapshot } from './commercialQuote.js';

describe('catalogIdsFromQuote', () => {
  it('returns no catalog links for legacy snapshots without lines', () => {
    expect(catalogIdsFromQuote({} as QuoteSnapshot)).toEqual([]);
  });

  it('keeps catalog entries in quote order and ignores other lines', () => {
    const quote: QuoteSnapshot = { currency: 'EGP', subtotal: 0, total: 0, discount: null, validityDays: 14, notes: [], lines: [
      { id: 'catalog:first', kind: 'tier', label: 'First', amount: 0 },
      { id: 'addon:other', kind: 'addon', label: 'Other', amount: 0 },
      { id: 'catalog:second', kind: 'catalog', label: 'Second', amount: 0 },
    ] };
    expect(catalogIdsFromQuote(quote)).toEqual(['first', 'second']);
  });
});
