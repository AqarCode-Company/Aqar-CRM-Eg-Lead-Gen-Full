export const COMMERCIAL_CATALOG_KINDS = ['product', 'service', 'package'] as const;
export const COMMERCIAL_BILLING_UNITS = ['per_project', 'per_month', 'per_year'] as const;
export type CommercialCatalogKind = (typeof COMMERCIAL_CATALOG_KINDS)[number];
export type CommercialBillingUnit = (typeof COMMERCIAL_BILLING_UNITS)[number];

export type CommercialCatalogEntry = {
  id: string;
  kind: CommercialCatalogKind;
  sourceId: string | null;
  nameAr: string;
  nameEn: string;
  priceEgp: number | null;
  unit: string;
};

export type NativeCommercialEntry = CommercialCatalogEntry & {
  sourceId: null;
  priceEgp: number;
  unit: CommercialBillingUnit;
};

export function validNativeCatalogInput(input: Record<string, unknown>): boolean {
  return COMMERCIAL_CATALOG_KINDS.some(kind => kind === input.kind)
    && COMMERCIAL_BILLING_UNITS.some(unit => unit === input.unit)
    && [input.nameAr, input.nameEn].every(name => typeof name === 'string' && name.trim().length >= 1 && name.trim().length <= 160)
    && typeof input.priceEgp === 'number' && Number.isFinite(input.priceEgp)
    && input.priceEgp >= 0 && input.priceEgp <= 9_999_999_999.99
    && Math.abs(input.priceEgp * 100 - Math.round(input.priceEgp * 100)) < 0.000001;
}
