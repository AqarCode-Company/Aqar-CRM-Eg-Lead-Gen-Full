/**
 * Labels for company values that are stored as short machine keys.
 *
 * The rule this module exists for: a key must never reach the screen. A value the app does
 * not recognise is said as "غير معروف" / "Unknown", not printed as `companies.websiteStatuses.has`
 * and not shown in whatever casing it happened to be stored in. The database keeps what it
 * was given; only the screen is translated, and the screen always answers with a word.
 */

type Translate = (path: string) => string;

/** The statuses the app knows. Anything else is unknown, and says so. */
export const WEBSITE_STATUSES = ['none', 'outdated', 'active', 'ota_only', 'unknown'] as const;

export type WebsiteStatusKey = (typeof WEBSITE_STATUSES)[number];

const isKnownStatus = (value: string): value is WebsiteStatusKey =>
  (WEBSITE_STATUSES as readonly string[]).includes(value);

/**
 * The label for a website status.
 *
 * A value outside the vocabulary — an import that wrote `has`, an older row, a typo — reads
 * as "unknown" rather than as its own key. That is the difference between a wrong word and a
 * broken screen.
 */
export function websiteStatusLabel(raw: string | null | undefined, t: Translate, locale: 'ar' | 'en' = 'en'): string {
  const value = (raw ?? '').trim();
  if (!value) return '—';
  const key = isKnownStatus(value) ? value : 'unknown';
  const path = `companies.websiteStatuses.${key}`;
  const label = t(path);
  // A locale that has not been filled in yet answers with the path. Never expose a storage
  // key as user-facing text; use a readable English fallback until the locale is translated.
  const fallback: Record<WebsiteStatusKey, string> = locale === 'ar'
    ? {
        none: 'لا يوجد موقع',
        outdated: 'موقع قديم',
        active: 'موقع نشط',
        ota_only: 'منصات الحجز فقط',
        unknown: 'غير معروف',
      }
    : {
        none: 'No website',
        outdated: 'Outdated website',
        active: 'Active website',
        ota_only: 'Booking platforms only',
        unknown: 'Unknown',
      };
  return label && label !== path ? label : fallback[key];
}
