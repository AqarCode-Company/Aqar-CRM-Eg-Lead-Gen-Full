/**
 * A proposal priced from a market package and a dated offer (BR-60).
 *
 * The screen builds the quote; this module works out, from the stored records, the discount the
 * package and the offer are worth, and the save refuses a quote whose discount says anything else.
 * Nothing here trusts a figure sent by the client:
 *
 *   - a package is the plan and the add-ons it names, sold below their sum; its saving is that sum
 *     less the package price, and the plan and every add-on of the package must be on the quote;
 *   - an offer runs between its first and last day, has not reached its cap of clients, and fits the
 *     package (the same market, or the package it names); it takes its percentage or amount off the
 *     package price, or off the build (the plan line) when there is no package;
 *   - the package's own part never ends under the package floor, and the proposal is not valid past
 *     the offer's last day.
 */
import type { PoolClient } from 'pg';

export type OfferFailure = { ok: false; status: number; code: string; error: string };
export type OfferDiscount = {
  ok: true;
  /** The amount the quote's discount must carry, or null when neither a package nor an offer is chosen. */
  amount: number | null;
  packageId: string | null;
  promotionId: string | null;
  reason: string | null;
  /** The latest number of days the proposal may be valid for, when an offer is chosen. */
  maxValidityDays: number | null;
};

const round2 = (value: number): number => Math.round(value * 100) / 100;
const fail = (status: number, code: string, error: string): OfferFailure => ({ ok: false, status, code, error });

type PackageRow = { id: string; sector_id: string; name_ar: string; plan_id: string | null; addon_ids: string[]; price_egp: number; floor_egp: number };
type PromotionRow = {
  id: string; sector_id: string | null; package_id: string | null; name_ar: string; kind: 'percent' | 'amount';
  value: string; max_uses: number | null; days_left: number; running: boolean; uses: number;
  /** The package's market is the offer's market or a type inside it (BR-73). */
  fits_package: boolean;
};

export async function proposalOfferDiscount(
  client: PoolClient,
  workspaceId: string,
  input: {
    proposalId: string;
    packageId: string | null;
    promotionId: string | null;
    tierId: string;
    addonIds: readonly string[];
    tierPrice: number;
    addonPrices: ReadonlyMap<string, number | null>;
  },
): Promise<OfferDiscount | OfferFailure> {
  const { packageId, promotionId } = input;
  if (!packageId && !promotionId) {
    return { ok: true, amount: null, packageId: null, promotionId: null, reason: null, maxValidityDays: null };
  }

  let pkg: PackageRow | null = null;
  let saving = 0;
  if (packageId) {
    const found = await client.query<PackageRow>(
      `select id, sector_id, name_ar, plan_id, addon_ids, price_egp, floor_egp
         from crm.price_packages where workspace_id = $1 and id = $2 and is_active`,
      [workspaceId, packageId],
    );
    pkg = found.rows[0] ?? null;
    if (!pkg) return fail(400, 'bad_package', 'That package is not offered in this workspace.');
    if (pkg.plan_id && pkg.plan_id !== input.tierId) {
      return fail(400, 'package_mismatch', 'The quote does not use the plan this package is built on.');
    }
    const chosen = new Set(input.addonIds);
    let parts = pkg.plan_id ? input.tierPrice : 0;
    for (const addonId of pkg.addon_ids) {
      const price = input.addonPrices.get(addonId);
      if (!chosen.has(addonId)) return fail(400, 'package_mismatch', 'The quote leaves out an add-on this package includes.');
      if (price === null || price === undefined) return fail(400, 'package_mismatch', 'An add-on of this package has no published price.');
      parts += price;
    }
    saving = round2(parts - Number(pkg.price_egp));
    if (saving < 0) return fail(409, 'price_changed', 'This package now costs more than its parts. Review the package price.');
  }

  let promotion: PromotionRow | null = null;
  let offerAmount = 0;
  if (promotionId) {
    const found = await client.query<PromotionRow>(
      `select pr.id, pr.sector_id, pr.package_id, pr.name_ar, pr.kind, pr.value::text, pr.max_uses,
              (pr.ends_on - current_date) as days_left,
              (pr.is_active and current_date between pr.starts_on and pr.ends_on) as running,
              (select count(*)::int from crm.promotion_redemptions r
                 join crm.commercial_proposals cp on cp.workspace_id = r.workspace_id and cp.id = r.proposal_id
                where r.workspace_id = pr.workspace_id and r.promotion_id = pr.id
                  and cp.id <> $3
                  and cp.id is distinct from (select supersedes_id from crm.commercial_proposals
                    where workspace_id = $1 and id = $3)
                  and cp.status in ('issued', 'accepted')) as uses,
              ($4::text is null or pr.sector_id is null or pr.sector_id in (
                 select held.id from crm.sectors held where held.workspace_id = $1 and held.id = $4
                  union all
                 select held.parent_id from crm.sectors held where held.workspace_id = $1 and held.id = $4
                  union all
                 select niche.parent_id from crm.sectors held
                   join crm.sectors niche on niche.workspace_id = held.workspace_id and niche.id = held.parent_id
                  where held.workspace_id = $1 and held.id = $4)) as fits_package
         from crm.price_promotions pr where pr.workspace_id = $1 and pr.id = $2`,
      [workspaceId, promotionId, input.proposalId, pkg?.sector_id ?? null],
    );
    promotion = found.rows[0] ?? null;
    if (!promotion) return fail(400, 'bad_offer', 'That offer is not in this workspace.');
    if (!promotion.running) return fail(409, 'offer_not_running', 'That offer is not running today.');
    if (promotion.max_uses !== null && promotion.uses >= promotion.max_uses) {
      return fail(409, 'offer_used_up', 'That offer has reached the number of clients it was capped at.');
    }
    if (promotion.package_id && promotion.package_id !== packageId) {
      return fail(400, 'offer_not_for_package', 'That offer is for another package.');
    }
    if (pkg && !promotion.fits_package) {
      return fail(400, 'offer_not_for_package', 'That offer is for another market.');
    }
    const base = pkg ? Number(pkg.price_egp) : input.tierPrice;
    const value = Number(promotion.value);
    offerAmount = round2(Math.min(base, promotion.kind === 'percent' ? (base * value) / 100 : value));
    if (pkg && Number(pkg.price_egp) - offerAmount < Number(pkg.floor_egp)) {
      return fail(400, 'below_package_floor', 'This offer would take the package below its floor.');
    }
  }

  const names = [pkg ? `باقة «${pkg.name_ar}»` : null, promotion ? `عرض «${promotion.name_ar}»` : null].filter(Boolean);
  return {
    ok: true,
    amount: round2(saving + offerAmount),
    packageId: pkg?.id ?? null,
    promotionId: promotion?.id ?? null,
    reason: names.join(' + '),
    maxValidityDays: promotion ? Math.max(1, Number(promotion.days_left)) : null,
  };
}
