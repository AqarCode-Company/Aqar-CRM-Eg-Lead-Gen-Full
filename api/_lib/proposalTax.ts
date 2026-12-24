/**
 * The tax line, frozen at the moment a proposal is issued.
 *
 * The kit publishes the rate, whether a VAT line applies, and the registration number. Reading them
 * at print time means a reprint after a change shows figures the issued row does not hold, so the
 * issue writes this snapshot onto the row and the document reads the row.
 *
 * No policy lives here: whatever the kit says is what is stored. If the kit says no VAT, the
 * snapshot says no VAT - it just says it as of the issue, not as of the print.
 */
export interface VatSnapshot {
  ratePercent: number | null;
  lineApplies: boolean;
  registrationNumber: string | null;
}

interface KitTax {
  rate_percent?: number | string | null;
  vat_line_applies?: boolean | null;
  vat_registration_number?: string | null;
}

export function vatSnapshotFrom(tax: KitTax | null | undefined): VatSnapshot {
  const rate = tax?.rate_percent === null || tax?.rate_percent === undefined ? NaN : Number(tax.rate_percent);
  return {
    ratePercent: Number.isFinite(rate) ? rate : null,
    // A line only applies when the kit says so *and* there is a registration number to print on it.
    lineApplies: Boolean(tax?.vat_line_applies) && Boolean(tax?.vat_registration_number),
    registrationNumber: tax?.vat_registration_number ?? null,
  };
}
