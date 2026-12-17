import type { Locale } from '../i18n/I18nContext';

/**
 * Formats timestamps in the configured timezone (default Africa/Cairo)
 * while strictly enforcing Latin digits (0-9) per specification.
 */
export function formatDateTime(
  date: Date | null | undefined,
  locale: Locale,
  timezone = 'Africa/Cairo',
): string {
  if (!date || Number.isNaN(date.getTime())) return '—';
  const intlLocale = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB-u-nu-latn';
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      timeZone: timezone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function formatDateOnly(
  date: Date | null | undefined,
  locale: Locale,
  timezone = 'Africa/Cairo',
): string {
  if (!date || Number.isNaN(date.getTime())) return '—';
  const intlLocale = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB-u-nu-latn';
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      timeZone: timezone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatNumber(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return new Intl.NumberFormat('en-US').format(val);
}

export function toDateInputValue(date: Date | null | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return '';
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function toDateTimeInputValue(date: Date | null | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return '';
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * The "visible / total" figure a list header shows.
 *
 * The total comes from a count query, the visible count from the rows actually on screen,
 * so a page of 50 out of 1,583 reads "50 / 1,583" and never repeats the page size as if it
 * were the size of the list. A total that lags behind the rows - a count that resolved
 * before a write, or a store that returns more rows than it counted - is raised to the
 * visible count rather than shown as a smaller number than the user can see.
 */
export function formatVisibleOfTotal(visible: number, total: number): string {
  const safeVisible = Number.isFinite(visible) ? Math.max(0, Math.trunc(visible)) : 0;
  const safeTotal = Number.isFinite(total) ? Math.max(0, Math.trunc(total)) : 0;
  return `${formatNumber(safeVisible)} / ${formatNumber(Math.max(safeVisible, safeTotal))}`;
}
