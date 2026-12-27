import type { PricePackage, PricePromotion } from '../market-pricing/pricingService';

const round2 = (value: number): number => Math.round(value * 100) / 100;

export type PackageOfferDiscount = {
  /** What the quote's discount has to carry: the package saving plus the offer (BR-60). */
  amount: number;
  reason: string;
  /** The proposal cannot stay valid after the offer ends. Null when no offer is chosen. */
  maxValidityDays: number | null;
};

/** Whole days from today to the offer's last day, counting today; at least 1 while it runs. */
export function daysLeft(endsOn: string, today: Date = new Date()): number {
  const end = Date.UTC(Number(endsOn.slice(0, 4)), Number(endsOn.slice(5, 7)) - 1, Number(endsOn.slice(8, 10)));
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.max(1, Math.round((end - start) / 86_400_000));
}

/** Offers that can sit on this package today: running, not full, and for this package or its market. */
export function offersFor(promotions: PricePromotion[], pkg: PricePackage | null): PricePromotion[] {
  return promotions.filter(
    (offer) =>
      offer.state === 'running' &&
      (offer.maxUses === null || offer.uses < offer.maxUses) &&
      (offer.packageId === null || offer.packageId === pkg?.id) &&
      (!pkg || offer.sectorId === null || offer.sectorId === pkg.sectorId),
  );
}

/**
 * The same sum the server makes in api/_lib/proposalOffer.ts: the package saves its parts minus its
 * price, and the offer comes off the package price (or the plan price with no package). The server
 * refuses a quote whose discount is not exactly this, so the screen shows the figure it will accept.
 */
export function packageOfferDiscount(input: {
  pkg: PricePackage | null;
  promotion: PricePromotion | null;
  tierPrice: number;
  addonPrices: Map<string, number | null>;
  ar: boolean;
  today?: Date;
}): PackageOfferDiscount | null {
  const { pkg, promotion, tierPrice, addonPrices, ar } = input;
  if (!pkg && !promotion) return null;
  let saving = 0;
  if (pkg) {
    let parts = pkg.planId ? tierPrice : 0;
    for (const id of pkg.addonIds) parts += addonPrices.get(id) ?? 0;
    saving = Math.max(0, round2(parts - pkg.priceEgp));
  }
  let offer = 0;
  if (promotion) {
    const base = pkg ? pkg.priceEgp : tierPrice;
    offer = round2(Math.min(base, promotion.kind === 'percent' ? (base * promotion.value) / 100 : promotion.value));
  }
  const names = [
    pkg ? (ar ? `باقة «${pkg.nameAr}»` : `Package “${pkg.nameEn}”`) : null,
    promotion ? (ar ? `عرض «${promotion.nameAr}»` : `Offer “${promotion.nameAr}”`) : null,
  ].filter(Boolean);
  return {
    amount: round2(saving + offer),
    reason: names.join(' + '),
    maxValidityDays: promotion ? daysLeft(promotion.endsOn, input.today) : null,
  };
}
