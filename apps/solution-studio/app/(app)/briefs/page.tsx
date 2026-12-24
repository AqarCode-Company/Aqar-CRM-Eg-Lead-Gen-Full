import { redirect } from 'next/navigation';

/**
 * The brief workspace moved to `/solutions`.
 *
 * `/briefs` was the first route over migration 0040 and it is in links people already have - the
 * app's home, the journey spec, and anything a colleague saved - so it redirects rather than
 * disappearing. The workspace itself lives at one address; a second copy of the same screen would
 * drift from it the first time either changed.
 */
export default function BriefsPage() {
  redirect('/solutions');
}
