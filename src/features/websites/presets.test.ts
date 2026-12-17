import { describe, expect, it } from 'vitest';
import { PRESETS } from './presets';
import { buildQuote, PricingError } from './pricing';
import { KIT } from './websitesData';

describe('quote presets', () => {
  it('offers exactly six starting points with distinct ids and names', () => {
    expect(PRESETS).toHaveLength(6);
    expect(new Set(PRESETS.map((preset) => preset.id)).size).toBe(6);
    expect(new Set(PRESETS.map((preset) => preset.name_ar)).size).toBe(6);
  });

  it('names only a tier and add-ons the price list actually carries', () => {
    const tierIds = new Set(KIT.tiers.map((tier) => tier.id));
    const addonIds = new Set(KIT.addons.map((addon) => addon.id));
    for (const preset of PRESETS) {
      expect(tierIds.has(preset.tierId)).toBe(true);
      for (const addonId of preset.addonIds) expect(addonIds.has(addonId)).toBe(true);
    }
  });

  it('builds a real quote for every preset, with no refusal', () => {
    for (const preset of PRESETS) {
      const quote = buildQuote({ tierId: preset.tierId, addonIds: preset.addonIds, extraPages: preset.extraPages });
      expect(quote.total).toBeGreaterThan(0);
      expect(quote.total).toBe(quote.subtotal);
      expect(() => buildQuote({ tierId: preset.tierId, addonIds: preset.addonIds, extraPages: preset.extraPages })).not.toThrow(PricingError);
    }
  });
});
