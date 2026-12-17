import { KIT } from './websitesData';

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
  kind: 'tier' | 'addon' | 'pages';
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
  /** What the client is told the price is good for. */
  validityDays: number;
  notes: string[];
}

export type PricingErrorCode =
  | 'unknown_tier'
  | 'unknown_addon'
  | 'discount_needs_attribution'
  | 'discount_not_positive'
  | 'discount_percent_over_100'
  | 'discount_fixed_over_subtotal'
  | 'discount_below_floor';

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

/** A tier's floor: the price a discount is not allowed to take the work below. */
export function tierFloor(tierId: string): number | null {
  const floors = KIT.client_facing?.discounts?.tier_floors ?? [];
  const match = floors.find((floor) => `tier:${floor.tier}` === tierId || floor.tier === tierId);
  return match ? Number(match.price) : null;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

export function tierPrice(tierId: string): { id: string; label: string; price: number; currency: string } {
  const tier = KIT.tiers.find((entry) => entry.id === tierId);
  if (!tier) throw new PricingError('unknown_tier', `Unknown tier: ${tierId}`);
  return {
    id: tier.id,
    label: tier.name_ar ?? tier.name ?? tier.id,
    price: Number(tier.price),
    currency: tier.currency || 'EGP',
  };
}

export function addonPrice(addonId: string): { id: string; label: string; price: number } {
  const addon = KIT.addons.find((entry) => entry.id === addonId);
  if (!addon) throw new PricingError('unknown_addon', `Unknown add-on: ${addonId}`);
  const price = Number(addon.price_default ?? addon.price_low ?? 0);
  return { id: addon.id, label: addon.name_ar ?? addon.name ?? addon.id, price };
}

export interface QuoteInput {
  tierId: string;
  addonIds: string[];
  /** Pages beyond what the tier includes, priced at the tier's own extra-page price. */
  extraPages?: number;
  discount?: Discount | null;
  validityDays?: number;
}

export function buildQuote(input: QuoteInput): Quote {
  const tier = tierPrice(input.tierId);
  const lines: PriceLine[] = [{ id: tier.id, label: tier.label, amount: round2(tier.price), kind: 'tier' }];
  const notes: string[] = [];

  const extraPages = Math.max(0, Math.trunc(input.extraPages ?? 0));
  if (extraPages > 0) {
    const kitTier = KIT.tiers.find((entry) => entry.id === input.tierId);
    const perPage = Number(kitTier?.pages?.extra_page_price ?? 0);
    if (perPage <= 0) {
      notes.push('الباقة دي مالهاش سعر صفحة زيادة، فالصفحات الزيادة بتتسعّر في العرض يدوي.');
    } else {
      lines.push({ id: `${tier.id}:extra-pages`, label: `${extraPages} صفحة زيادة`, amount: round2(perPage * extraPages), kind: 'pages' });
    }
  }

  for (const addonId of input.addonIds) {
    const addon = addonPrice(addonId);
    lines.push({ id: addon.id, label: addon.label, amount: round2(addon.price), kind: 'addon' });
  }

  const subtotal = round2(lines.reduce((sum, line) => sum + line.amount, 0));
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
    // A fixed discount larger than the subtotal is a data-entry mistake, not a free quote: refuse it rather
    // than silently showing a smaller discount than the one typed.
    if (kind === 'amount' && value > subtotal) {
      throw new PricingError('discount_fixed_over_subtotal', 'A fixed discount cannot exceed the subtotal');
    }
    const raw = kind === 'percent' ? (subtotal * value) / 100 : value;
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
    discount,
    total,
    validityDays: input.validityDays ?? 14,
    notes,
  };
}
