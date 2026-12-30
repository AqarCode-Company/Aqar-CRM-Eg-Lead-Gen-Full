import { KIT } from './websitesData';
import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';
import { addonSelectionIssues } from '@aqar/contracts/website-pricing';

/**
 * One pricing function, and the only place a quote number is calculated.
 *
 * The view never adds anything up. A quote is built here from the price list, and every figure the screen
 * shows comes back from this function, so a tier price and an add-on price cannot drift from the list and a
 * discount cannot quietly change what a line costs.
 *
 * Source of truth: the prices come from the price list this module reads (today the delivery kit's tiers and
 * add-ons, which are the same figures the pricing table will hold once that table lands). When the table is
 * merged this file reads it instead and nothing else changes: no other file knows where a price lives.
 */
export interface PriceLine {
  id: string;
  label: string;
  amount: number;
  /** Extra pages, add-ons and the tier itself are all lines; the kind is what the proposal prints. */
  kind: 'tier' | 'addon' | 'pages' | 'catalog';
  unit?: string;
  nameEn?: string;
  nameAr?: string;
  includesEn?: string[];
  includesAr?: string[];
}

export interface Discount {
  kind: 'percent' | 'amount';
  value: number;
  reason: string;
  /** Who applied it. A discount with no name is not a discount, it is an untraceable number. */
  actor: string;
}

export interface Quote {
  currency: string;
  lines: PriceLine[];
  subtotal: number;
  discount: { amount: number; kind: Discount['kind']; value: number; reason: string; actor: string } | null;
  total: number;
  monthlyTotal?: number;
  yearlyTotal?: number;
  /** What the client is told the price is good for. */
  validityDays: number;
  notes: string[];
}

export type PricingErrorCode =
  | 'unknown_tier'
  | 'unknown_addon'
  | 'unpriced_addon'
  | 'discount_needs_attribution'
  | 'discount_not_positive'
  | 'discount_percent_over_100'
  | 'discount_fixed_over_subtotal'
  | 'discount_below_floor'
  | 'discount_over_published_max'
  | 'too_many_pages'
  | 'addon_rule';

/** A quote that cannot be built. The code is what the screen translates; the message stays for the log. */
export class PricingError extends Error {
  readonly code: PricingErrorCode;

  constructor(code: PricingErrorCode, message: string) {
    super(message);
    this.name = 'PricingError';
    this.code = code;
  }
}

/** The five discounts the price list publishes, with the conditions attached to each. */
export interface Promo {
  id: string;
  name_ar: string;
  percent: number;
  conditions_ar: string[];
  requiresAnyAddon: string[] | null;
}

export function promos(): Promo[] {
  const list = KIT.client_facing?.discounts?.promos ?? [];
  return list.map((promo) => ({
    id: promo.id,
    name_ar: promo.name_ar,
    percent: Number(promo.percent),
    conditions_ar: promo.conditions_ar ?? [],
    requiresAnyAddon: promo.requires_any_addon ?? null,
  }));
}

/**
 * Whether a promotion may be applied to a quote.
 *
 * The price list declares the add-ons a promotion needs (`requires_any_addon`); the discount itself
 * is only a percentage, so nothing downstream can tell an eligible use from an ineligible one. The
 * check belongs here, next to the data that states the condition, and it is re-run whenever the
 * quote's add-ons change.
 */
export function promoEligible(promo: Promo, addonIds: readonly string[]): boolean {
  const required = promo.requiresAnyAddon;
  if (!required || required.length === 0) return true;
  // The promotion names its add-ons bare ("maintenance"); the catalogue and the quote carry them
  // prefixed ("addon:maintenance"). Comparing the strings literally made every promotion ineligible,
  // which is worse than the bug this check was added for: the discount could not be applied at all.
  return required.some((requiredId) => addonIds.some((id) => bareAddonId(id) === bareAddonId(requiredId)));
}

/** The add-on identifier without its catalogue prefix, so two spellings of one add-on compare equal. */
export function bareAddonId(id: string): string {
  return id.replace(/^addon:/, '');
}

/** A tier's floor: the price a discount is not allowed to take the work below. */
export function tierFloor(tierId: string): number | null {
  const floors = KIT.client_facing?.discounts?.tier_floors ?? [];
  const match = floors.find((floor) => `tier:${floor.tier}` === tierId || floor.tier === tierId);
  return match ? Number(match.price) : null;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** The most extra pages crm.commercial_proposals stores (0042_commercial_proposals.sql). */
export const MAX_EXTRA_PAGES = 200;

export function tierPrice(tierId: string, published?: readonly WebsitePlan[]): { id: string; label: string; price: number; currency: string; nameAr?: string; nameEn?: string; includesAr?: string[]; includesEn?: string[] } {
  // The kit names a tier "tier:t1-start"; the proposals screen and the published catalogue name the
  // same plan "start". Both spellings reach here, so both resolve to the same tier.
  const tier =
    KIT.tiers.find((entry) => entry.id === tierId) ??
    KIT.tiers.find((entry) => /^tier:t[0-3]-(.+)$/.exec(entry.id)?.[1] === tierId);
  if (!tier) throw new PricingError('unknown_tier', `Unknown tier: ${tierId}`);
  const planId = /^tier:t[0-3]-(design|start|dashboard|store)$/.exec(tier.id)?.[1];
  const live = published?.find(({ id }) => id === planId);
  if (published && !live) throw new PricingError('unknown_tier', 'Tier is missing from the published catalogue');
  return {
    id: tier.id,
    label: live?.nameAr ?? tier.name_ar ?? tier.name ?? tier.id,
    ...(live ? { nameAr: live.nameAr, nameEn: live.nameEn, includesAr: live.includesAr, includesEn: live.includesEn } : {}),
    price: live?.priceEgp ?? Number(tier.price),
    currency: tier.currency || 'EGP',
  };
}

export function addonPrice(addonId: string, published?: readonly WebsiteAddon[]): Omit<PriceLine, 'kind' | 'amount'> & { price: number } {
  if (published) {
    const addon = published.find(({ id }) => id === addonId);
    if (!addon) throw new PricingError('unknown_addon', `Unknown add-on: ${addonId}`);
    if (addon.priceEgp === null) throw new PricingError('unpriced_addon', 'Add-on needs a separate quote.');
    return { id: addon.id, label: addon.nameAr, nameAr: addon.nameAr, nameEn: addon.nameEn,
      includesAr: addon.includesAr, includesEn: addon.includesEn, price: addon.priceEgp, unit: addon.unit };
  }
  const addon = KIT.addons.find((entry) => entry.id === addonId);
  if (!addon) throw new PricingError('unknown_addon', `Unknown add-on: ${addonId}`);
  if (typeof addon.price_default !== 'number') throw new PricingError('unpriced_addon', 'Add-on needs a separate quote.');
  return { id: addon.id, label: addon.name_ar ?? addon.name ?? addon.id, price: addon.price_default, unit: addon.unit };
}

export interface QuoteInput {
  tierId: string;
  addonIds: string[];
  /** Pages beyond what the tier includes, priced at the tier's own extra-page price. */
  extraPages?: number;
  discount?: Discount | null;
  validityDays?: number;
  published?: { plans: readonly WebsitePlan[]; addons: readonly WebsiteAddon[] };
}

export function buildQuote(input: QuoteInput): Quote {
  if (input.published && addonSelectionIssues(input.addonIds, input.published.addons).length) {
    throw new PricingError('addon_rule', 'The selected add-ons violate catalogue rules.');
  }
  const tier = tierPrice(input.tierId, input.published?.plans);
  const { price: tierAmount, currency: _currency, ...tierLine } = tier;
  const lines: PriceLine[] = [{ ...tierLine, amount: round2(tierAmount), kind: 'tier' }];
  const notes: string[] = [];

  const extraPages = Math.max(0, Math.trunc(input.extraPages ?? 0));
  // 0042_commercial_proposals.sql stores extra_pages between 0 and 200 and the API refuses more, so
  // the module refuses the same count instead of pricing a document the table cannot hold.
  if (extraPages > MAX_EXTRA_PAGES) {
    throw new PricingError('too_many_pages', `A quote cannot carry more than ${MAX_EXTRA_PAGES} extra pages`);
  }
  if (extraPages > 0) {
    const kitTier = KIT.tiers.find((entry) => entry.id === input.tierId);
    const perPage = Number(kitTier?.pages?.extra_page_price ?? 0);
    if (perPage <= 0) {
      notes.push('الباقة دي مالهاش سعر صفحة زيادة، فالصفحات الزيادة بتتسعّر في العرض يدوي.');
    } else {
      lines.push({ id: `${tier.id}:extra-pages`, label: `${extraPages} صفحة زيادة`, amount: round2(perPage * extraPages), kind: 'pages' });
    }
  }

  for (const addonId of new Set(input.addonIds)) {
    const { price, ...addon } = addonPrice(addonId, input.published?.addons);
    lines.push({ ...addon, amount: round2(price), kind: 'addon' });
  }

  const unitTotal = (unit: string) => round2(lines.reduce((sum, line) => sum + (line.unit === unit ? line.amount : 0), 0));
  const deferred = new Set(['per_month', 'per_year', 'per_hour']);
  const subtotal = round2(lines.reduce((sum, line) => sum + (line.unit && deferred.has(line.unit) ? 0 : line.amount), 0));
  const monthlyTotal = unitTotal('per_month');
  const yearlyTotal = unitTotal('per_year');
  let discount: Quote['discount'] = null;

  if (input.discount) {
    const { kind, value, reason, actor } = input.discount;
    if (!reason.trim() || !actor.trim()) {
      throw new PricingError('discount_needs_attribution', 'A discount needs a reason and a name');
    }
    if (!Number.isFinite(value) || value <= 0) {
      throw new PricingError('discount_not_positive', 'A discount must be greater than zero');
    }
    if (kind === 'percent' && value > 100) {
      throw new PricingError('discount_percent_over_100', 'A percentage discount cannot exceed 100%');
    }
    // The price list publishes a ceiling on a manual discount and nothing used to read it, so the
    // published ceiling was not a ceiling. It is enforced here, next to the other discount rules.
    const publishedMax = Number(KIT.client_facing?.discounts?.max_total_percent ?? 100);
    if (kind === 'percent' && Number.isFinite(publishedMax) && value > publishedMax) {
      throw new PricingError('discount_over_published_max', `A discount cannot exceed the published maximum of ${publishedMax}%`);
    }
    // A fixed discount larger than the subtotal is a data-entry mistake, not a free quote: refuse it rather
    // than silently showing a smaller discount than the one typed.
    if (kind === 'amount' && value > subtotal) {
      throw new PricingError('discount_fixed_over_subtotal', 'A fixed discount cannot exceed the subtotal');
    }
    // The published policy computes a percentage promotion on the build value, not on the add-ons:
    // the kit's condition reads "يتحسب على قيمة البناء مش على الإضافات". The build is the tier line.
    const percentBase = kind === 'percent' ? round2(tierAmount) : subtotal;
    const raw = kind === 'percent' ? (percentBase * value) / 100 : value;
    // A discount never turns the price negative and never takes the total above the list price.
    const amount = round2(Math.min(raw, subtotal));
    discount = { amount, kind, value, reason: reason.trim(), actor: actor.trim() };
  }

  const total = round2(Math.max(0, subtotal - (discount?.amount ?? 0)));
  // A discount may not take the work below the tier's published floor.
  const floor = tierFloor(input.tierId);
  if (discount && floor !== null && total < floor) {
    throw new PricingError('discount_below_floor', `A discount cannot take this tier below its floor of ${floor}`);
  }
  return {
    currency: tier.currency,
    lines,
    subtotal,
    monthlyTotal,
    yearlyTotal,
    discount,
    total,
    validityDays: input.validityDays ?? 14,
    notes,
  };
}
