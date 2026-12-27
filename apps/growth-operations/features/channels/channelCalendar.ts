/** The calendar day it is right now in a timezone, as `YYYY-MM-DD`. */
export function dayInTimezone(timezone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/**
 * The coming days, as the days a property would look at before quoting a stay.
 *
 * They start from the property's own day. Counted from the UTC day, the first cell showed
 * yesterday for the first hours after midnight in Cairo and Riyadh.
 */
export function upcomingDays(timezone: string, count = 28, now = new Date()): string[] {
  const cursor = new Date(`${dayInTimezone(timezone, now)}T00:00:00Z`);
  const days: string[] = [];
  for (let index = 0; index < count; index += 1) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

/**
 * The address a channel reads the published feed from.
 *
 * The feed is answered by the API, so its address is built on the API's host when the app is
 * configured with one. The page's own host only answers it where the app and the API share one.
 */
export function feedAddress(path: string | null, apiBaseUrl: string | undefined, pageOrigin: string): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  const origin = apiBaseUrl && /^https?:\/\//i.test(apiBaseUrl) ? new URL(apiBaseUrl).origin : pageOrigin;
  return `${origin}${path}`;
}
