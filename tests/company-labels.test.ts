import { describe, expect, it } from 'vitest';
import { websiteStatusLabel, WEBSITE_STATUSES } from '../src/lib/companyLabels';

/**
 * A stored key must never reach the screen.
 *
 * The bug these tests exist for: a company row carried `website_status = 'has'`, which is not
 * in the app's vocabulary, and the screen printed `companies.websiteStatuses.has` in the
 * middle of an Arabic card. The fix is not a better translation — it is that an unknown value
 * is *said*, as "غير معروف" / "Unknown", and never printed raw.
 */
const t = (path: string) => {
  const table: Record<string, string> = {
    'companies.websiteStatuses.none': 'لا يوجد موقع',
    'companies.websiteStatuses.active': 'موقع نشط',
    'companies.websiteStatuses.outdated': 'موقع قديم',
    'companies.websiteStatuses.ota_only': 'منصات حجز فقط',
    'companies.websiteStatuses.unknown': 'غير معروف',
  };
  return table[path] ?? path;
};

describe('the website status label', () => {
  it('translates every status the app knows', () => {
    expect(websiteStatusLabel('active', t)).toBe('موقع نشط');
    expect(websiteStatusLabel('ota_only', t)).toBe('منصات حجز فقط');
    for (const status of WEBSITE_STATUSES) {
      expect(websiteStatusLabel(status, t)).not.toContain('companies.');
    }
  });

  it('says "unknown" for a value outside the vocabulary instead of printing the key', () => {
    expect(websiteStatusLabel('has', t)).toBe('غير معروف');
    expect(websiteStatusLabel('SOME_IMPORT_VALUE', t)).toBe('غير معروف');
    expect(websiteStatusLabel('has', t)).not.toContain('websiteStatuses');
  });

  it('has a dash for a missing value, not a word', () => {
    expect(websiteStatusLabel(null, t)).toBe('—');
    expect(websiteStatusLabel('   ', t)).toBe('—');
  });

  it('never returns a dotted path, even from a locale that has no entry', () => {
    const empty = (path: string) => path;
    for (const value of [...WEBSITE_STATUSES, 'has', 'nonsense']) {
      expect(websiteStatusLabel(value, empty)).not.toContain('.');
    }
  });
});
