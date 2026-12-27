import { WebsitePricingLink } from './WebsitePricing';
import { WebsitesView } from './WebsitesView';

/** The kit, with the way to the public price list in its header for whoever may edit it. */
export function WebsitesLanding() {
  return <WebsitesView actions={<WebsitePricingLink />} />;
}
