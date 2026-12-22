import { describe, expect, it } from 'vitest';
import { buildQuote } from './pricing';
import { buildProposal, lineLabel } from './proposal';

const issuedOn = new Date('2026-12-17T12:00:00.000Z');
const quote = buildQuote({ tierId: 'tier:t1-start', addonIds: [], extraPages: 0 });

describe('buildProposal', () => {
  it('numbers the proposal from the quote + client, not from a counter or a random value', () => {
    const first = buildProposal({
      quote,
      tierId: 'tier:t1-start',
      addonIds: [],
      extraPages: 0,
      issuedOn,
      clientKey: 'Acme Corp',
    });
    const again = buildProposal({
      quote,
      tierId: 'tier:t1-start',
      addonIds: [],
      extraPages: 0,
      issuedOn,
      clientKey: 'Acme Corp',
    });
    expect(first.number).toBe(again.number);
    expect(first.number).toMatch(/^Q-20261217-[0-9A-F]{16}$/);

    const otherTier = buildQuote({ tierId: 'tier:t2-dashboard', addonIds: [], extraPages: 0 });
    expect(
      buildProposal({
        quote: otherTier,
        tierId: 'tier:t2-dashboard',
        addonIds: [],
        extraPages: 0,
        issuedOn,
        clientKey: 'Acme Corp',
      }).number,
    ).not.toBe(first.number);
  });

  it('produces different numbers for different clients with the same quote', () => {
    const base = {
      quote,
      tierId: 'tier:t1-start',
      addonIds: [] as string[],
      extraPages: 0,
      issuedOn,
    };
    const a = buildProposal({ ...base, clientKey: 'Client A' });
    const b = buildProposal({ ...base, clientKey: 'Client B' });
    expect(a.number).not.toBe(b.number);
  });

  it('normalizes client key so case and surrounding whitespace do not change the number', () => {
    const base = {
      quote,
      tierId: 'tier:t1-start',
      addonIds: [] as string[],
      extraPages: 0,
      issuedOn,
    };
    const a = buildProposal({ ...base, clientKey: '  Acme Corp  ' });
    const b = buildProposal({ ...base, clientKey: 'acme corp' });
    expect(a.number).toBe(b.number);
  });

  it('falls back to unknown-client when the key is empty or whitespace', () => {
    const base = {
      quote,
      tierId: 'tier:t1-start',
      addonIds: [] as string[],
      extraPages: 0,
      issuedOn,
    };
    const empty = buildProposal({ ...base, clientKey: '' });
    const spaces = buildProposal({ ...base, clientKey: '   ' });
    const explicit = buildProposal({ ...base, clientKey: 'unknown-client' });
    expect(empty.number).toBe(spaces.number);
    expect(empty.number).toBe(explicit.number);
  });

  it('scopes the number by workspace when provided', () => {
    const base = {
      quote,
      tierId: 'tier:t1-start',
      addonIds: [] as string[],
      extraPages: 0,
      issuedOn,
      clientKey: 'Acme',
    };
    const a = buildProposal({ ...base, workspaceId: 'ws-1' });
    const b = buildProposal({ ...base, workspaceId: 'ws-2' });
    expect(a.number).not.toBe(b.number);
  });

  it('dates the proposal the day it is issued and expires it with the quote window', () => {
    const doc = buildProposal({
      quote,
      tierId: 'tier:t1-start',
      addonIds: [],
      extraPages: 0,
      issuedOn,
      clientKey: 'Acme',
    });
    expect(doc.issuedOn).toBe('2026-12-17');
    expect(doc.validUntil).toBe('2026-12-31');
    expect(doc.validUntil > doc.issuedOn).toBe(true);
  });

  it('keeps validity as a pure civil-date offset even near UTC midnight', () => {
    // 2026-12-17 01:30 UTC is still 2026-12-17 in Africa/Cairo (UTC+2).
    const nearMidnightUtc = new Date('2026-12-17T01:30:00.000Z');
    const doc = buildProposal({
      quote,
      tierId: 'tier:t1-start',
      addonIds: [],
      extraPages: 0,
      issuedOn: nearMidnightUtc,
      clientKey: 'Acme',
      timeZone: 'Africa/Cairo',
    });
    expect(doc.issuedOn).toBe('2026-12-17');
    expect(doc.validUntil).toBe('2026-12-31');
  });

  it('prints the payment stages the tier actually asks for', () => {
    const two = buildProposal({
      quote,
      tierId: 'tier:t0-design',
      addonIds: [],
      extraPages: 0,
      issuedOn,
      clientKey: 'Acme',
    });
    expect(two.paymentStages.map((stage) => stage.percent)).toEqual([50, 50]);
    const three = buildProposal({
      quote,
      tierId: 'tier:t1-start',
      addonIds: [],
      extraPages: 0,
      issuedOn,
      clientKey: 'Acme',
    });
    expect(three.paymentStages.map((stage) => stage.percent)).toEqual([50, 40, 10]);
  });

  it('only claims VAT when the price list says a VAT line applies', () => {
    const doc = buildProposal({
      quote,
      tierId: 'tier:t1-start',
      addonIds: [],
      extraPages: 0,
      issuedOn,
      clientKey: 'Acme',
    });
    expect(doc.vatApplies).toBe(false);
    expect(doc.vatRatePercent).toBe(14);
  });

  it('names every price line in the document language, not the interface language', () => {
    const full = buildQuote({ tierId: 'tier:t1-start', addonIds: ['addon:branding'], extraPages: 2 });
    const arabic = /[\u0600-\u06FF]/;
    for (const line of full.lines) {
      expect(lineLabel(line, 'en')).not.toMatch(arabic);
      expect(lineLabel(line, 'ar')).toMatch(arabic);
    }
    const tierLine = full.lines.find((line) => line.kind === 'tier')!;
    expect(lineLabel(tierLine, 'en')).toBe('Starter site');
    expect(lineLabel(tierLine, 'ar')).toBe('موقع بداية');
    const addonLine = full.lines.find((line) => line.kind === 'addon')!;
    expect(lineLabel(addonLine, 'en')).not.toMatch(arabic);
    const pageLine = full.lines.find((line) => line.kind === 'pages')!;
    expect(lineLabel(pageLine, 'en')).toBe('2 extra pages');
    expect(lineLabel(pageLine, 'ar')).toBe('2 صفحة زيادة');
  });
});

describe('proposal reference guarantee', () => {
  const base = {
    quote,
    tierId: 'tier:t1-start',
    addonIds: [] as string[],
    extraPages: 0,
    issuedOn,
    workspaceId: 'ws-1',
  };

  it('gives two quotes that differ only in validity two different references', () => {
    const shortWindow = buildQuote({ tierId: 'tier:t1-start', addonIds: [], extraPages: 0, validityDays: 14 });
    const longWindow = buildQuote({ tierId: 'tier:t1-start', addonIds: [], extraPages: 0, validityDays: 30 });
    expect(shortWindow.total).toBe(longWindow.total);
    expect(shortWindow.validityDays).not.toBe(longWindow.validityDays);

    const a = buildProposal({ ...base, quote: shortWindow, clientKey: 'Acme Corp' });
    const b = buildProposal({ ...base, quote: longWindow, clientKey: 'Acme Corp' });
    expect(a.validUntil).not.toBe(b.validUntil);
    expect(a.number).not.toBe(b.number);
  });

  it('scopes the reference to the workspace', () => {
    const here = buildProposal({ ...base, clientKey: 'Acme Corp' });
    const elsewhere = buildProposal({ ...base, workspaceId: 'ws-2', clientKey: 'Acme Corp' });
    expect(here.number).not.toBe(elsewhere.number);
  });

  it('states the limit it cannot fix: an unnamed client is one configuration, not a document', () => {
    // Two proposals for unnamed clients with the same terms on the same day are indistinguishable by
    // construction, so they share a reference. A per-document number needs a persisted proposal row;
    // this test exists so the limit is written down rather than assumed away.
    const first = buildProposal({ ...base, clientKey: '' });
    const second = buildProposal({ ...base, clientKey: '   ' });
    expect(first.number).toBe(second.number);
  });
});
