import { describe, expect, it } from 'vitest';
import { websiteStatusLabel } from './companyLabels';

const t = (key: string) => key;

describe('websiteStatusLabel', () => {
  it('maps a known status to its catalogue key', () => {
    // With no catalogue behind it, the helper answers with the word, never the dotted path.
    expect(websiteStatusLabel('ota_only', t)).toBe('ota_only');
  });

  it('never renders a key for a value the catalogue does not know', () => {
    // Production data carries "has" in website_status: a text column, so the value is not bounded
    // by the enum. It used to reach the screen as "companies.websiteStatuses.has".
    expect(websiteStatusLabel('has', t)).toBe('unknown');
    expect(websiteStatusLabel(null, t)).toBe('—');
    expect(websiteStatusLabel('', t)).toBe('—');
  });
});
