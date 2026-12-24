import { describe, expect, it } from 'vitest';
import kit from '../features/websites/data/kit.export.json';
import { publishedTierFloors, publishedVat } from './websitePricing';

/**
 * The API's copy of the published prices is the kit's copy.
 *
 * `publishedTierFloors` and `publishedVat` exist so the API can check a quote without reaching the
 * kit JSON, which a function bundle cannot import (see api/_lib/apiModuleGraph.test.ts). A copy
 * that can drift is worse than no copy, so this reads the export the screens read and fails on any
 * difference: republish the kit with a different floor or a VAT registration number and this test
 * says so, in the same pull request.
 */
const kitFloors = (kit as { client_facing?: { discounts?: { tier_floors?: { tier: string; price: number }[] } } })
  .client_facing?.discounts?.tier_floors ?? [];
const kitTax = (kit as {
  client_facing?: { tax?: { rate_percent?: number | null; vat_registration_number?: string | null; vat_line_applies?: boolean | null } };
}).client_facing?.tax ?? {};

describe('the published prices the API holds', () => {
  it('carries every tier floor the kit publishes, with the same number', () => {
    const fromKit = kitFloors.map((floor) => ({ tier: floor.tier, price: Number(floor.price) }));
    expect([...publishedTierFloors].map((floor) => ({ tier: floor.tier, price: floor.price }))).toEqual(fromKit);
  });

  it('carries the kit VAT block the issue path stores on the proposal', () => {
    expect(publishedVat).toEqual({
      rate_percent: kitTax.rate_percent ?? null,
      vat_registration_number: kitTax.vat_registration_number ?? null,
      vat_line_applies: kitTax.vat_line_applies ?? false,
    });
  });
});
