export const websitePlanIds = ['design', 'start', 'dashboard', 'store'] as const;
export type WebsitePlanId = (typeof websitePlanIds)[number];

export type WebsitePlanFields = {
  nameEn: string;
  nameAr: string;
  priceEgp: number;
  deliveryDays: number;
  includesEn: string[];
  includesAr: string[];
};

export type WebsitePlan = WebsitePlanFields & { id: WebsitePlanId };
export type EditableWebsitePlan = WebsitePlan & { version: number };
export type WebsitePricingChange = {
  version: number;
  actorUid: string;
  actorEmail: string | null;
  changedAt: string;
  before: WebsitePlanFields;
  after: WebsitePlanFields;
};

export type WebsiteAddonFields = {
  nameEn: string;
  nameAr: string;
  priceEgp: number | null;
  includesEn: string[];
  includesAr: string[];
};
export type WebsiteAddon = WebsiteAddonFields & {
  id: string;
  unit: string;
  unitSuffixEn: string;
  unitSuffixAr: string;
};
export type EditableWebsiteAddon = WebsiteAddon & { version: number; floorEgp: number | null; highEgp: number | null };
export type WebsiteAddonChange = Omit<WebsitePricingChange, 'before' | 'after'> & {
  before: WebsiteAddonFields;
  after: WebsiteAddonFields;
};

/**
 * What an add-on's price is per, said in the owner's language.
 *
 * It lives here, beside the add-on types, because the API needs it too: the API must not reach
 * `websitesData`, whose first line imports the kit export JSON, and a JSON import in an ESM
 * function bundle throws at load and takes every route down with it.
 */
export function addonUnitSuffix(unit: string | undefined, locale: 'ar' | 'en'): string {
  if (unit === 'per_month') return locale === 'ar' ? 'شهريًا' : 'per month';
  if (unit === 'per_hour') return locale === 'ar' ? 'بالساعة' : 'per hour';
  if (unit === 'per_year') return locale === 'ar' ? 'سنويًا' : 'per year';
  if (unit === 'per_page') return locale === 'ar' ? 'للصفحة' : 'per page';
  if (unit === 'per_integration') return locale === 'ar' ? 'للربط' : 'per integration';
  if (unit === 'per_session') return locale === 'ar' ? 'للجلسة' : 'per session';
  if (unit === 'per_project') return locale === 'ar' ? 'للمشروع' : 'per project';
  return '';
}

/**
 * The published floor for each tier, in EGP, and the VAT block, exactly as the kit export carries
 * them.
 *
 * They live here for the same reason addonUnitSuffix does: the API needs them, and the API must not
 * reach an app's `websitesData.ts`, whose first line imports the kit JSON. A JSON
 * import in an ESM function bundle throws as the graph loads and takes every route down with it,
 * which is what happened on 17 and 24 December. `apps/commercial-hub/features/websites/publishedPrices.test.ts` fails if these
 * drift from the kit, so the copy cannot go stale without someone seeing it.
 */
export const publishedTierFloors: readonly { tier: string; price: number }[] = [
  { tier: 't1-start', price: 7000 },
  { tier: 't2-dashboard', price: 20000 },
  { tier: 't3-store', price: 45000 },
];

export const publishedVat = {
  rate_percent: 14,
  vat_registration_number: null as string | null,
  vat_line_applies: false,
};

export function addonPriceRange(addon: { price_low?: number | null; price_default?: number | null; price_high?: number | null }): {
  low: number | null;
  high: number | null;
} {
  const low = typeof addon.price_low === 'number' ? addon.price_low : null;
  const high = typeof addon.price_high === 'number' ? addon.price_high : null;
  return low !== null && high !== null && low !== high ? { low, high } : { low: null, high: null };
}
