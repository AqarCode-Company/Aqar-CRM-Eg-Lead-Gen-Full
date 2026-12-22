import { describe, expect, it } from 'vitest';
import { pricingCatalogueUrl } from './pricingCatalogue';

/**
 * The published catalogue is served by the API, which is not always this app's origin. When
 * NEXT_PUBLIC_API_BASE_URL points at a CRM API on another host, the quote builder has to read the
 * catalogue there too; reading a relative path would leave it with no catalogue while the editor
 * that published it worked.
 */
describe('the published catalogue address', () => {
  it('reads the catalogue from the configured API origin', () => {
    expect(pricingCatalogueUrl('https://crm.example.com/api/db')).toBe(
      'https://crm.example.com/api/db/website-pricing-public',
    );
  });

  it('falls back to this origin when no API base is configured', () => {
    const original = process.env.NEXT_PUBLIC_API_BASE_URL;
    try {
      // The default parameter reads the environment, so the test has to clear it: a machine with the
      // variable set would otherwise assert the configured origin and fail on a correct helper.
      process.env.NEXT_PUBLIC_API_BASE_URL = '';
      expect(pricingCatalogueUrl()).toBe('/api/db/website-pricing-public');
      expect(pricingCatalogueUrl(undefined)).toBe('/api/db/website-pricing-public');
      expect(pricingCatalogueUrl('')).toBe('/api/db/website-pricing-public');
    } finally {
      if (original === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
      else process.env.NEXT_PUBLIC_API_BASE_URL = original;
    }
  });
});
