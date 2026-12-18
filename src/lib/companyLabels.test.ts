import { describe, expect, it } from 'vitest';
import { websiteStatusLabel } from './companyLabels';

const t = (key: string) => key;

describe('websiteStatusLabel', () => {
  it('maps a known status to its catalogue key', () => {
    expect(websiteStatusLabel(t, 'ota_only')).toBe('companies.websiteStatuses.ota_only');
  });

  it('never renders a key for a value the catalogue does not know', () => {
    // Production data carries "has" in website_status: a text column, so the value is not bounded
    // by the enum. It used to reach the screen as "companies.websiteStatuses.has".
    expect(websiteStatusLabel(t, 'has')).toBe('companies.websiteStatuses.unknown');
    expect(websiteStatusLabel(t, null)).toBe('companies.websiteStatuses.unknown');
    expect(websiteStatusLabel(t, undefined)).toBe('companies.websiteStatuses.unknown');
    expect(websiteStatusLabel(t, { nope: true })).toBe('companies.websiteStatuses.unknown');
  });
});
