import { describe, expect, it } from 'vitest';
import { vatSnapshotFrom } from './proposalTax.js';

/**
 * The snapshot the issue writes onto the proposal row.
 *
 * The point of the snapshot is that it stops moving: once stored, a reprint reads the row and not
 * the price list. These cases pin what the snapshot takes from the kit, and that a kit which says
 * "no VAT" produces a snapshot that says "no VAT" rather than an invented line.
 */
describe('the tax snapshot taken at issue', () => {
  it('takes the rate, the line flag and the registration from the kit as they stand', () => {
    expect(vatSnapshotFrom({ rate_percent: 14, vat_line_applies: false, vat_registration_number: null })).toEqual({
      ratePercent: 14,
      lineApplies: false,
      registrationNumber: null,
    });
  });

  it('adds no line when the kit publishes no registration number, whatever the flag says', () => {
    expect(vatSnapshotFrom({ rate_percent: 14, vat_line_applies: true, vat_registration_number: null })).toEqual({
      ratePercent: 14,
      lineApplies: false,
      registrationNumber: null,
    });
  });

  it('carries the registration when the kit has one', () => {
    expect(vatSnapshotFrom({ rate_percent: 14, vat_line_applies: true, vat_registration_number: 'EG-123' })).toEqual({
      ratePercent: 14,
      lineApplies: true,
      registrationNumber: 'EG-123',
    });
  });

  it('answers a null rate rather than a made-up one when the kit says nothing', () => {
    expect(vatSnapshotFrom({}).ratePercent).toBeNull();
    expect(vatSnapshotFrom(null).ratePercent).toBeNull();
  });

  it('does not change when the kit changes afterwards, because it is a value', () => {
    const kit = { rate_percent: 12, vat_line_applies: false, vat_registration_number: null };
    const taken = vatSnapshotFrom(kit);
    kit.rate_percent = 14;
    expect(taken.ratePercent).toBe(12);
  });
});
