/**
 * URLs as text, done once.
 *
 * A stored URL is a value, not a label. Printing it puts a scheme, a path and percent-encoded
 * Arabic in front of the reader: `https://mrslia.com/%d9%85%d8%b1...` is unreadable, and it is the
 * same string the database happens to hold. What a reader needs is the domain, decoded, lower case,
 * with no scheme and no path, and the thing it belongs to as the link text.
 */

/** Decode percent-escapes, tolerating a value that is not valid encoding. */
export function decodeUrlText(value: string): string {
  let out = value.trim();
  for (let pass = 0; pass < 2 && /%[0-9A-Fa-f]{2}/.test(out); pass += 1) {
    try {
      out = decodeURIComponent(out);
    } catch {
      break;
    }
  }
  return out;
}

/** The host without `www.`, lower case, or an empty string when there is no usable host. */
export function bareDomain(value: string | null | undefined): string {
  if (!value) return '';
  const raw = decodeUrlText(value);
  if (!raw) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`;
  try {
    const url = new URL(withScheme);
    if (!/^https?:$/.test(url.protocol)) return '';
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    return host.includes('.') ? host : '';
  } catch {
    return '';
  }
}

/** A URL that may be opened: http or https with a real host, and nothing else. */
export function usableUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const raw = decodeUrlText(value);
  if (!raw) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`;
  try {
    const url = new URL(withScheme);
    if (!/^https?:$/.test(url.protocol)) return null;
    if (!url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** True when a string carries a percent-escape, which never belongs in visible text. */
export function hasPercentEncoding(value: string): boolean {
  return /%[0-9A-Fa-f]{2}/.test(value);
}
