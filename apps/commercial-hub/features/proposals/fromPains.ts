import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';

/** One pain of the client's market as `company-pains-get` returns it, with the service that answers it. */
export type ClientPain = {
  id: string;
  pain: string;
  state: 'suspected' | 'confirmed' | 'denied' | null;
  service: { kind: 'plan' | 'addon'; id: string } | null;
};

export type PainStart = {
  tierId: string | null;
  /** Distinct published plans linked to confirmed needs. More than one needs a seller's decision. */
  planChoices: string[];
  addonIds: string[];
  /** The confirmed pains the choices came from, named on the screen. */
  from: string[];
  /** Confirmed pains whose service is not on the published list, so nothing was chosen for them. */
  unpriced: string[];
};

/**
 * The first draft of a proposal for a client: the services that answer the pains it confirmed.
 *
 * Only confirmed pains count. A single linked plan can be preselected. Conflicting plan links
 * require a choice because price alone cannot establish feature coverage. An add-on is chosen only
 * while the published list prices it.
 */
export function startFromPains(
  pains: ClientPain[],
  published: { plans: WebsitePlan[]; addons: WebsiteAddon[] },
): PainStart {
  const confirmed = pains.filter((pain) => pain.state === 'confirmed' && pain.service);
  const plans = new Set<string>();
  const addonIds: string[] = [];
  const from: string[] = [];
  const unpriced: string[] = [];
  for (const pain of confirmed) {
    const service = pain.service!;
    if (service.kind === 'plan') {
      const plan = published.plans.find((entry) => entry.id === service.id);
      if (!plan) {
        unpriced.push(pain.pain);
        continue;
      }
      plans.add(plan.id);
    } else {
      const addon = published.addons.find((entry) => entry.id === service.id);
      if (!addon || addon.priceEgp === null) {
        unpriced.push(pain.pain);
        continue;
      }
      if (!addonIds.includes(addon.id)) addonIds.push(addon.id);
    }
    from.push(pain.pain);
  }
  const planChoices = [...plans];
  return { tierId: planChoices.length === 1 ? (planChoices[0] ?? null) : null, planChoices, addonIds, from, unpriced };
}
