import { describe, expect, it } from 'vitest';
import { buildQuote } from './pricing';
import { buildProposal, lineLabel } from './proposal';

const issuedOn = new Date('2026-12-17T12:00:00.000Z');
const quote = buildQuote({ tierId: 'tier:t1-start', addonIds: [], extraPages: 0 });

describe('buildProposal', () => {
  const base = {
    quote,
    tierId: 'tier:t1-start',
    addonIds: [] as string[],
    extraPages: 0,
    issuedOn,
    timeZone: 'Africa/Cairo',
  };

  it('issues no number for a document nobody has issued', () => {
    // A name is not an identity: any number derived here would be shared by two customers with the same
    // name, so the reference comes from an issued, stored proposal and never from this function.
    expect(buildProposal({ ...base, clientKey: 'Acme Corp' }).number).toBeNull();
    expect(buildProposal({ ...base, clientKey: '' }).number).toBeNull();
  });

  it('keys the configuration by its terms, not by a counter or a random value', () => {
    const first = buildProposal({ ...base, clientKey: 'Acme Corp', workspaceId: 'ws-1' });
    const again = buildProposal({ ...base, clientKey: 'Acme Corp', workspaceId: 'ws-1' });
    expect(first.configurationKey).toBe(again.configurationKey);

    const otherTier = buildQuote({ tierId: 'tier:t2-dashboard', addonIds: [], extraPages: 0 });
    const different = buildProposal({ ...base, quote: otherTier, tierId: 'tier:t2-dashboard', clientKey: 'Acme Corp', workspaceId: 'ws-1' });
    expect(different.configurationKey).not.toBe(first.configurationKey);
  });

  it('normalizes the client key so case and surrounding whitespace do not change the configuration', () => {
    const a = buildProposal({ ...base, clientKey: '  Acme Corp  ', workspaceId: 'ws-1' });
    const b = buildProposal({ ...base, clientKey: 'acme corp', workspaceId: 'ws-1' });
    expect(a.configurationKey).toBe(b.configurationKey);
  });

  it('leaves drafts without a stable workspace and client identity unkeyed', () => {
    expect(buildProposal({ ...base, clientKey: '' }).configurationKey).toBeNull();
    expect(buildProposal({ ...base, clientKey: '   ', workspaceId: 'ws-1' }).configurationKey).toBeNull();
    expect(buildProposal({ ...base, clientKey: 'Acme Corp' }).configurationKey).toBeNull();
    expect(buildProposal({ ...base, clientKey: 'Acme Corp', workspaceId: 'ws-1' }).configurationKey).not.toBeNull();
  });

  it('scopes the configuration by workspace when provided', () => {
    const a = buildProposal({ ...base, clientKey: 'Acme', workspaceId: 'ws-1' });
    const b = buildProposal({ ...base, clientKey: 'Acme', workspaceId: 'ws-2' });
    expect(a.configurationKey).not.toBe(b.configurationKey);
  });

  it('dates the proposal the day it is issued and expires it with the quote window', () => {
    const doc = buildProposal({
      quote,
      tierId: 'tier:t1-start',
      addonIds: [],
      extraPages: 0,
      issuedOn,
      timeZone: 'Africa/Cairo',
      clientKey: 'Acme',
    });
    expect(doc.issuedOn).toBe('2026-12-17');
    expect(doc.validUntil).toBe('2026-12-31');
    expect(doc.validUntil > doc.issuedOn).toBe(true);
  });

  it('dates the document in the workspace zone it is given', () => {
    // 22:30 UTC on the 17th is already the 18th in Riyadh and in Cairo, and still the 17th in London.
    const lateEvening = new Date('2026-12-17T22:30:00.000Z');
    const at = (timeZone: string) => buildProposal({ ...base, issuedOn: lateEvening, clientKey: 'Acme', timeZone });
    expect(at('Asia/Riyadh').issuedOn).toBe('2026-12-18');
    expect(at('Asia/Riyadh').validUntil).toBe('2027-01-01');
    expect(at('Europe/London').issuedOn).toBe('2026-12-17');
    expect(at('Europe/London').validUntil).toBe('2026-12-31');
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
      timeZone: 'Africa/Cairo',
      clientKey: 'Acme',
    });
    expect(two.paymentStages.map((stage) => stage.percent)).toEqual([50, 50]);
    const three = buildProposal({
      quote,
      tierId: 'tier:t1-start',
      addonIds: [],
      extraPages: 0,
      issuedOn,
      timeZone: 'Africa/Cairo',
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
      timeZone: 'Africa/Cairo',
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
