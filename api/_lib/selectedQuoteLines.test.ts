import { describe, expect, it } from 'vitest';
import type { QuoteSnapshot } from './commercialQuote.js';
import { selectedQuoteLinesMatch } from './selectedQuoteLines.js';

const quote = (lines: QuoteSnapshot['lines']): QuoteSnapshot => ({
  currency: 'EGP', lines, subtotal: 100, total: 100, discount: null, validityDays: 14, notes: [],
});
const tier = { id: 'tier:t1-start', label: 'Start', amount: 100, kind: 'tier' };
const addon = { id: 'addon:maintenance', label: 'Maintenance', amount: 20, kind: 'addon', unit: 'per_month' };
const units = new Map([['addon:maintenance', 'per_month']]);

describe('selected catalogue lines', () => {
  it('accepts the matching plan and add-on with their published billing units', () => {
    expect(selectedQuoteLinesMatch(quote([tier, addon]), 'start', ['addon:maintenance'], units)).toBe(true);
  });
  it('rejects a different plan, missing or extra add-ons and altered billing units', () => {
    expect(selectedQuoteLinesMatch(quote([tier, addon]), 'store', ['addon:maintenance'], units)).toBe(false);
    expect(selectedQuoteLinesMatch(quote([tier]), 'start', ['addon:maintenance'], units)).toBe(false);
    expect(selectedQuoteLinesMatch(quote([tier, addon]), 'start', [], units)).toBe(false);
    expect(selectedQuoteLinesMatch(quote([tier, { ...addon, unit: 'per_project' }]), 'start', ['addon:maintenance'], units)).toBe(false);
    expect(selectedQuoteLinesMatch(quote([tier, addon]), 'start', ['addon:maintenance', 'maintenance'], units)).toBe(false);
  });
});
