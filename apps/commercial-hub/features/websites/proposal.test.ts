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
    expect(first.number).toMatch(/^Q-20261217-[0-9A-F]{6}$/);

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
