import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import PrivacyPolicyPage, { metadata as privacy } from './privacy-policy/page';
import TermsPage, { metadata as terms } from './terms/page';
import DataDeletionPage, { metadata as deletion } from './data-deletion/page';
import DataDeletionConfirmedPage, { metadata as confirmed } from './data-deletion/confirmed/page';
import robots from './robots';
import sitemap from './sitemap';

const pages = [
  ['privacy-policy', PrivacyPolicyPage],
  ['terms', TermsPage],
  ['data-deletion', DataDeletionPage],
  ['data-deletion/confirmed', DataDeletionConfirmedPage],
] as const;

describe('public legal routes', () => {
  afterEach(cleanup);

  it.each(pages)('renders %s inside the public shell', (_path, Page) => {
    render(<Page />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('AqarCode');
    expect(text.length).toBeGreaterThan(200);
  });
});

describe('what a search engine may list', () => {
  it('lists the three legal pages, each under its own address', () => {
    for (const [path, metadata] of [['/privacy-policy', privacy], ['/terms', terms], ['/data-deletion', deletion]] as const) {
      expect(metadata.robots).toEqual({ index: true, follow: true });
      expect(metadata.alternates?.canonical).toBe(`https://aqar-crm-eg.vercel.app${path}`);
    }
    expect(sitemap().map((entry) => new URL(entry.url).pathname)).toEqual(['/privacy-policy', '/terms', '/data-deletion']);
  });

  it('keeps the deletion confirmation and every signed-in screen out', () => {
    expect(confirmed.robots).toEqual({ index: false, follow: false });
    expect(robots().rules).toEqual({
      userAgent: '*',
      disallow: ['/', '/data-deletion/confirmed'],
      allow: ['/privacy-policy$', '/terms$', '/data-deletion$'],
    });
  });
});
