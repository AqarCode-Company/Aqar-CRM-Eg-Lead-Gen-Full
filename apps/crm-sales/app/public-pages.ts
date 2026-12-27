import type { Metadata } from 'next';
import { LEGAL } from '@aqar/ui/legal/legal-config';

/** The pages a search engine may list. Everything else in the product is behind sign-in. */
export const INDEXABLE_PATHS = ['/privacy-policy', '/terms', '/data-deletion'] as const;

/** What a public page tells a search engine and a link preview about itself. */
export function publicPageMetadata({ path, title, description }: { path: string; title: string; description: string }): Metadata {
  const index = INDEXABLE_PATHS.some((entry) => entry === path);
  const url = `${LEGAL.appUrl}${path}`;
  return {
    title,
    description,
    robots: { index, follow: index },
    alternates: { canonical: url },
    openGraph: { type: 'website', locale: 'ar_EG', url, title, description },
    twitter: { card: 'summary', title, description },
  };
}
