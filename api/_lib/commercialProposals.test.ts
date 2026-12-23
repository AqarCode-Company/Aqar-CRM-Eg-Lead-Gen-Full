import { describe, expect, it } from 'vitest';
import { checkQuote, proposalReference } from './commercialProposals.js';

const addonPrices = new Map<string, number | null>([['addon:maintenance', 750]]);
const published = { tierPrice: 12900, addonPrices };

const quote = (overrides: Record<string, unknown> = {}) => ({
  currency: 'EGP',
  lines: [
    { id: 'tier:start', label: 'موقع بداية', amount: 12900, kind: 'tier' },
    { id: 'addon:maintenance', label: 'صيانة', amount: 750, kind: 'addon', unit: 'per_month' },
  ],
  subtotal: 13650,
  discount: null,
  total: 13650,
  monthlyTotal: 750,
  validityDays: 14,
  notes: [],
  ...overrides,
});

describe('the proposal quote check', () => {
  it('accepts a quote whose lines, subtotal and total agree with the published price list', () => {
    const checked = checkQuote(quote(), published);
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(checked.quote.total).toBe(13650);
  });

  it('refuses a tier priced from a list that is no longer published', () => {
    const lines = [{ id: 'tier:start', label: 'موقع بداية', amount: 11900, kind: 'tier' }];
    const checked = checkQuote(quote({ lines, subtotal: 11900, total: 11900, monthlyTotal: undefined }), published);
    expect(checked).toMatchObject({ ok: false, code: 'price_changed' });
  });

  it('refuses a subtotal that is not the sum of its lines', () => {
    const checked = checkQuote(quote({ subtotal: 13000, total: 13000 }), published);
    expect(checked).toMatchObject({ ok: false, code: 'lines_do_not_add_up' });
  });

  it('refuses a total that ignores the discount', () => {
    const discount = { kind: 'percent', value: 10, reason: 'عميل قديم', actor: 'mostafa' };
    const checked = checkQuote(quote({ discount, total: 13650 }), published);
    expect(checked).toMatchObject({ ok: false, code: 'lines_do_not_add_up' });
  });

  it('refuses a discount with no reason or no name attached', () => {
    const discount = { kind: 'amount', value: 500, reason: '', actor: 'mostafa' };
    const checked = checkQuote(quote({ discount, total: 13150 }), published);
    expect(checked).toMatchObject({ ok: false, code: 'bad_quote' });
  });

  it('computes a percentage discount from the subtotal, not from the client', () => {
    const discount = { kind: 'percent', value: 10, reason: 'عميل قديم', actor: 'mostafa' };
    const checked = checkQuote(quote({ discount, total: 12285 }), published);
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(checked.quote.discount?.amount).toBe(1365);
  });

  it('refuses a validity window outside the published bounds', () => {
    expect(checkQuote(quote({ validityDays: 0 }), published)).toMatchObject({ ok: false, code: 'bad_quote' });
    expect(checkQuote(quote({ validityDays: 400 }), published)).toMatchObject({ ok: false, code: 'bad_quote' });
  });
});

describe('the issued reference', () => {
  it('carries the issue day and a slice of the row id', () => {
    const reference = proposalReference('8f14e45f-ceea-467f-a1b2-0123456789ab', new Date('2026-12-24T10:00:00Z'));
    expect(reference).toBe('CP-20261224-8F14E4');
  });
});
