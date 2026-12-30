import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';
import type { UpsellContext } from './proposalService';
import { suggestFromRequirements } from './fromRequirements';

/** Suggest only explicitly linked, currently priced add-ons absent from accepted proposals. */
export function selectUpsellAddons(context: UpsellContext, published: { plans: WebsitePlan[]; addons: WebsiteAddon[] }) {
  const included = new Set(context.includedAddonIds);
  const { reasons } = suggestFromRequirements(context.coverage, published);
  return published.addons.flatMap(addon => {
    if (included.has(addon.id) || addon.priceEgp === null) return [];
    const requirements = [...new Set(reasons.filter(reason => reason.state === 'suggested' &&
      reason.system?.service?.kind === 'addon' && reason.system.service.id === addon.id).map(reason => reason.requirement))];
    return requirements.length ? [{ addon, requirements }] : [];
  });
}
