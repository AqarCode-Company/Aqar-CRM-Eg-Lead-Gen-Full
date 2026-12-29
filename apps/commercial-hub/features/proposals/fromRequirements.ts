import type { BusinessCoverage, BusinessSystem } from '@aqar/contracts/business-profile';
import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';

export type RequirementReason = {
  requirement: string;
  system: BusinessSystem | null;
  state: 'suggested' | 'unlinked' | 'unavailable';
};

/** Only explicit links to currently published, priced services can suggest a selection. */
export function suggestFromRequirements(
  coverage: BusinessCoverage, published: { plans: WebsitePlan[]; addons: WebsiteAddon[] },
) {
  const plans = new Set<string>();
  const addons = new Set<string>();
  const reasons: RequirementReason[] = coverage.requirements.map(requirement => {
    const link = coverage.links.find(item => item.requirement === requirement);
    if (!link) return { requirement, system: null, state: 'unlinked' };
    const system = coverage.systems.find(item => item.id === link.systemId) ?? null;
    const service = system?.service;
    if (!system || system.stance === 'later' || !service || service.priceEgp === null)
      return { requirement, system, state: 'unavailable' };
    const available = service.kind === 'plan'
      ? published.plans.some(p => p.id === service.id)
      : published.addons.some(a => a.id === service.id && a.priceEgp !== null);
    if (!available) return { requirement, system, state: 'unavailable' };
    if (service.kind === 'plan') plans.add(service.id);
    else addons.add(service.id);
    return { requirement, system, state: 'suggested' };
  });
  // Count only reviewed links to a published plan. This is not a claim that a
  // plan covers other requirements, and price never determines the ranking.
  const planCoverage = [...plans].map(id => ({
    id,
    linkedRequirements: reasons.filter(reason => reason.state === 'suggested' &&
      reason.system?.service?.kind === 'plan' && reason.system.service.id === id).map(reason => reason.requirement),
  })).sort((a, b) => b.linkedRequirements.length - a.linkedRequirements.length || a.id.localeCompare(b.id));
  return { planChoices: [...plans], planCoverage, addonIds: [...addons], reasons };
}
