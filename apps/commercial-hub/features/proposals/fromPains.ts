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
  addonIds: string[];
  /** The confirmed pains the choices came from, named on the screen. */
  from: string[];
  /** Confirmed pains whose service is not on the published list, so nothing was chosen for them. */
  unpriced: string[];
};

/**
 * The first draft of a proposal for a client: the services that answer the pains it confirmed.
 *
 * Only a pain the client confirmed counts; a suspected one is a question to ask first. Of the plans,
 * the largest wins, because the bigger site holds what the smaller one does. An add-on is chosen only
 * while the published list prices it.
 */
export function startFromPains(
  pains: ClientPain[],
  published: { plans: WebsitePlan[]; addons: WebsiteAddon[] },
): PainStart {
  const confirmed = pains.filter((pain) => pain.state === 'confirmed' && pain.service);
  let tier: WebsitePlan | null = null;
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
      if (!tier || plan.priceEgp > tier.priceEgp) tier = plan;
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
  return { tierId: tier?.id ?? null, addonIds, from, unpriced };
}
