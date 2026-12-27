import type { MetadataRoute } from 'next';
import { LEGAL } from '@aqar/ui/legal/legal-config';
import { INDEXABLE_PATHS } from './public-pages';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', disallow: ['/', '/data-deletion/confirmed'], allow: INDEXABLE_PATHS.map((path) => `${path}$`) },
    sitemap: `${LEGAL.appUrl}/sitemap.xml`,
  };
}
