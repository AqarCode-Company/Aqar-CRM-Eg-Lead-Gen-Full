/**
 * Company labels that come from data rather than from a closed list in the component.
 *
 * `website_status` is a text column, so a row can carry a value the catalogue has never heard of
 * (imported or legacy rows do). Interpolating it straight into `t()` renders the key itself -
 * "companies.websiteStatuses.has" - which is what a customer then reads. Anything the catalogue
 * does not know is shown as "unknown", never as a key.
 */
export const WEBSITE_STATUSES = ['none', 'outdated', 'active', 'ota_only', 'unknown'] as const;
export type WebsiteStatus = (typeof WEBSITE_STATUSES)[number];

export function websiteStatusLabel(t: (key: string) => string, value: unknown): string {
  const status = typeof value === 'string' && (WEBSITE_STATUSES as readonly string[]).includes(value)
    ? value
    : 'unknown';
  return t(`companies.websiteStatuses.${status}`);
}
