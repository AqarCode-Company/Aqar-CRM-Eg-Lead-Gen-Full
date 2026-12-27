import type { MetadataRoute } from 'next';
import { LEGAL } from '@aqar/ui/legal/legal-config';
import { INDEXABLE_PATHS } from './public-pages';

export default function sitemap(): MetadataRoute.Sitemap {
  return INDEXABLE_PATHS.map((path) => ({ url: `${LEGAL.appUrl}${path}` }));
}
