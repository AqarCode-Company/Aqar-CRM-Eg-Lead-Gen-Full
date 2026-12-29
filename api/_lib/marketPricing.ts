/**
 * What the market charges for each system, what we charge, our bundles, and the offers that run.
 *
 * Migration 0062 creates the tables. A competitor's price is one package of one competitor, tied to
 * the market system it buys, with its unit. Prices are only ever compared within one unit and one
 * currency: a monthly subscription is not set against a one-time build, and dollars are listed apart
 * unless the row carries the rate it was converted at. Nothing that can be counted is stored: the
 * lowest, middle and highest price, how many competitors publish one, and where our price sits are
 * worked out when the page opens.
 *
 * A package is a published plan and add-ons for one market, sold below the sum of their prices and
 * never below the sum of their floors. An offer has a first and a last day; one offer never takes more
 * than the published maximum, and an offer on a package never takes it below the package floor.
 *
 * Every statement is scoped by the authenticated workspace (`user.uid`), never by the request body.
 */
import { randomUUID } from "node:crypto";
import { getDbPool, type AuthUser, type DbApiResult } from "./db.js";
import { marketAppliesClause } from "./scope.js";
import { assertWritableWorkspace } from "./workspaceGuard.js";
import { publishedTierFloors } from "../../packages/contracts/src/website-pricing.js";

/** The most one offer may take off, in percent. The same ceiling the price list puts on discounts. */
export const MAX_OFFER_PERCENT = 20;
const CODE = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const MAX_CONDITIONS = 10;
const MAX_CONDITION = 300;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function whole(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isInteger(number) ? number : null;
}

function fail(status: number, error: string, code: string): DbApiResult {
  return { status, body: { error, code } };
}

/** A plan's floor: the published tier floor, or the plan price itself when none is published. */
export function planFloor(planId: string, planPrice: number): number {
  const match = publishedTierFloors.find(({ tier }) => tier.replace(/^t\d-/, "") === planId);
  return match ? match.price : planPrice;
}

/** The price of a set of parts, and the least it may be sold for. Unknown or unpriced parts are named. */
export function partsOf(
  planId: string | null,
  addonIds: readonly string[],
  plans: ReadonlyMap<string, number>,
  addons: ReadonlyMap<string, { price: number | null; floor: number | null }>,
): { price: number; floor: number; missing: string[] } {
  let price = 0;
  let floor = 0;
  const missing: string[] = [];
  if (planId) {
    const planPrice = plans.get(planId);
    if (planPrice === undefined) missing.push(planId);
    else {
      price += planPrice;
      floor += planFloor(planId, planPrice);
    }
  }
  for (const id of addonIds) {
    const addon = addons.get(id);
    if (!addon || addon.price === null) missing.push(id);
    else {
      price += addon.price;
      floor += addon.floor ?? addon.price;
    }
  }
  return { price, floor, missing };
}

/** Where a price sits among others of the same unit: below all, above all, or between. */
export function positionAmong(price: number, others: readonly number[]): "lowest" | "middle" | "highest" | null {
  if (!others.length) return null;
  if (price < Math.min(...others)) return "lowest";
  if (price > Math.max(...others)) return "highest";
  return "middle";
}

async function priceList(client: { query: ReturnType<typeof getDbPool>["query"] }) {
  const [plans, addons] = await Promise.all([
    client.query<{ id: string; price_egp: number }>("select id, price_egp from crm.website_pricing_plans"),
    client.query<{ id: string; price_egp: number | null; floor_egp: number | null }>(
      "select id, price_egp, floor_egp from crm.website_pricing_addons",
    ),
  ]);
  return {
    plans: new Map(plans.rows.map((row) => [row.id, Number(row.price_egp)])),
    addons: new Map(
      addons.rows.map((row) => [
        row.id,
        {
          price: row.price_egp === null ? null : Number(row.price_egp),
          floor: row.floor_egp === null ? null : Number(row.floor_egp),
        },
      ]),
    ),
  };
}

type PriceRow = {
  id: string;
  system_id: string | null;
  competitor_id: string;
  competitor: string;
  package_name: string | null;
  price_unit: string | null;
  amount_min: string | null;
  amount_max: string | null;
  currency: string | null;
  regular_amount: string | null;
  offer_ends_on: string | null;
  fx_rate_egp: string | null;
  conditions: string | null;
  source_url: string | null;
  observed_on: string;
  verification_status: string;
};

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((x, y) => x - y);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

/** The pounds a row stands for, when it is in pounds or carries the rate it was converted at. */
function inPounds(amount: number | null, row: PriceRow): number | null {
  if (amount === null) return null;
  if (row.currency === "EGP") return amount;
  if (row.fx_rate_egp !== null) return Math.round(amount * Number(row.fx_rate_egp));
  return null;
}

/** Prices, packages and offers of a market, compared within one unit and one currency. */
export async function marketPricingMap(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const scope = asRecord(body);
  const pool = getDbPool();
  const params: unknown[] = [user.uid];
  const market = (alias: string) =>
    marketAppliesClause(scope.market, alias, (value) => `$${params.push(value)}`)
      .map((part) => ` and ${part}`)
      .join("");
  const systemsSql = `
    select s.id, s.code, s.name_ar, s.name_en, s.stance, s.sector_id, s.plan_id, s.addon_id,
           plan.price_egp as plan_price, addon.price_egp as addon_price, addon.unit as addon_unit,
           coalesce(plan.name_ar, addon.name_ar) as service_ar, coalesce(plan.name_en, addon.name_en) as service_en
      from crm.market_systems s
      left join crm.website_pricing_plans plan on plan.id = s.plan_id
      left join crm.website_pricing_addons addon on addon.id = s.addon_id
     where s.workspace_id = $1 and s.is_active${market("s")}
     order by s.position, s.code`;
  const systemParams = [...params];
  params.length = 1;
  const packagesSql = `
    select id, sector_id, code, name_ar, name_en, summary_ar, plan_id, addon_ids, price_egp, floor_egp,
           delivery_days, position, is_active
      from crm.price_packages p where p.workspace_id = $1${market("p")} order by p.position, p.code`;
  const packageParams = [...params];

  const [systems, prices, packages, promotions, list] = await Promise.all([
    pool.query<Record<string, unknown>>(systemsSql, systemParams),
    pool.query<PriceRow>(
      `select o.id, o.system_id, o.competitor_id, coalesce(c.name_en, c.display_name) as competitor, o.package_name,
              o.price_unit, o.amount_min, o.amount_max, o.currency, o.regular_amount, o.offer_ends_on::text,
              o.fx_rate_egp, o.conditions, o.source_url, o.observed_at::date::text as observed_on, o.verification_status
         from crm.competitor_pricing_observations o
         join crm.competitors c on c.workspace_id = o.workspace_id and c.id = o.competitor_id and c.is_deleted = false
        where o.workspace_id = $1
        order by o.amount_min nulls last, o.id`,
      [user.uid],
    ),
    pool.query<Record<string, unknown>>(packagesSql, packageParams),
    pool.query<Record<string, unknown>>(
      `select pr.id, pr.sector_id, pr.package_id, pr.code, pr.name_ar, pr.kind, pr.value, pr.starts_on::text,
              pr.ends_on::text, pr.max_uses, pr.conditions_ar, pr.is_active,
              (select count(*)::int from crm.promotion_redemptions r
                 join crm.commercial_proposals q on q.workspace_id = r.workspace_id and q.id = r.proposal_id
                where r.workspace_id = pr.workspace_id and r.promotion_id = pr.id and q.status in ('issued', 'accepted')) as uses,
              case when not pr.is_active then 'stopped'
                   when current_date < pr.starts_on then 'upcoming'
                   when current_date > pr.ends_on then 'ended'
                   else 'running' end as state
         from crm.price_promotions pr
        where pr.workspace_id = $1
        order by pr.starts_on desc, pr.code`,
      [user.uid],
    ),
    priceList(pool),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const bySystem = new Map<string, PriceRow[]>();
  let unassigned = 0;
  for (const row of prices.rows) {
    if (!row.system_id) {
      unassigned += 1;
      continue;
    }
    bySystem.set(row.system_id, [...(bySystem.get(row.system_id) ?? []), row]);
  }

  const marketSystems = systems.rows.map((system) => {
    const rows = bySystem.get(String(system.id)) ?? [];
    const groups = new Map<string, number[]>();
    const foreign: { unit: string; currency: string; amount: number; competitor: string }[] = [];
    for (const row of rows) {
      const unit = row.price_unit ?? "unknown";
      const low = row.amount_min === null ? null : Number(row.amount_min);
      const pounds = inPounds(low, row);
      if (pounds !== null && unit !== "percent_of_booking") groups.set(unit, [...(groups.get(unit) ?? []), pounds]);
      else if (low !== null && row.currency && row.currency !== "EGP")
        foreign.push({ unit, currency: row.currency, amount: low, competitor: row.competitor });
    }
    const ourPrice = system.plan_price ?? system.addon_price;
    const ourUnit = system.plan_id ? "one_time" : system.addon_unit === "per_month" ? "monthly" : system.addon_unit === "per_year" ? "yearly" : "one_time";
    const units = [...groups.entries()].map(([unit, values]) => ({
      unit,
      count: values.length,
      min: Math.min(...values),
      median: median(values),
      max: Math.max(...values),
    }));
    const sameUnit = groups.get(ourUnit) ?? [];
    return {
      id: system.id,
      code: system.code,
      nameAr: system.name_ar,
      nameEn: system.name_en,
      stance: system.stance,
      service:
        ourPrice === null || ourPrice === undefined
          ? null
          : {
              id: system.plan_id ?? system.addon_id,
              nameAr: system.service_ar,
              nameEn: system.service_en,
              priceEgp: Number(ourPrice),
              unit: ourUnit,
            },
      units,
      foreign,
      position: ourPrice === null || ourPrice === undefined ? null : positionAmong(Number(ourPrice), sameUnit),
      competitorsPriced: new Set(rows.filter((row) => row.amount_min !== null).map((row) => row.competitor_id)).size,
      competitorsOnRequest: new Set(rows.filter((row) => row.price_unit === "on_request").map((row) => row.competitor_id)).size,
      competitorsFree: new Set(rows.filter((row) => row.price_unit === "free").map((row) => row.competitor_id)).size,
      offers: rows
        .filter((row) => row.regular_amount !== null)
        .map((row) => ({
          competitor: row.competitor,
          packageName: row.package_name,
          amount: row.amount_min === null ? null : Number(row.amount_min),
          regular: Number(row.regular_amount),
          currency: row.currency,
          unit: row.price_unit,
          endsOn: row.offer_ends_on,
          ended: row.offer_ends_on !== null && row.offer_ends_on < today,
        })),
      prices: rows.map((row) => ({
        id: row.id,
        competitorId: row.competitor_id,
        competitor: row.competitor,
        packageName: row.package_name,
        unit: row.price_unit,
        min: row.amount_min === null ? null : Number(row.amount_min),
        max: row.amount_max === null ? null : Number(row.amount_max),
        currency: row.currency,
        regular: row.regular_amount === null ? null : Number(row.regular_amount),
        conditions: row.conditions,
        sourceUrl: row.source_url,
        observedOn: row.observed_on,
        status: row.verification_status,
      })),
    };
  });

  return {
    status: 200,
    body: {
      systems: marketSystems,
      unassignedPrices: unassigned,
      packages: packages.rows.map((row) => {
        const addonIds = (row.addon_ids as string[] | null) ?? [];
        const parts = partsOf((row.plan_id as string | null) ?? null, addonIds, list.plans, list.addons);
        const price = Number(row.price_egp);
        return {
          id: row.id,
          sectorId: row.sector_id,
          code: row.code,
          nameAr: row.name_ar,
          nameEn: row.name_en,
          summaryAr: row.summary_ar,
          planId: row.plan_id,
          addonIds,
          priceEgp: price,
          floorEgp: Number(row.floor_egp),
          deliveryDays: Number(row.delivery_days),
          isActive: row.is_active,
          partsEgp: parts.missing.length ? null : parts.price,
          partsFloorEgp: parts.missing.length ? null : parts.floor,
          savingEgp: parts.missing.length ? null : parts.price - price,
        };
      }),
      promotions: promotions.rows.map((row) => ({
        id: row.id,
        sectorId: row.sector_id,
        packageId: row.package_id,
        code: row.code,
        nameAr: row.name_ar,
        kind: row.kind,
        value: Number(row.value),
        startsOn: row.starts_on,
        endsOn: row.ends_on,
        maxUses: row.max_uses,
        uses: row.uses,
        conditionsAr: row.conditions_ar,
        state: row.state,
      })),
      maxOfferPercent: MAX_OFFER_PERCENT,
    },
  };
}

async function audit(
  client: { query: ReturnType<typeof getDbPool>["query"] },
  user: AuthUser,
  action: string,
  entity: string,
  entityId: string,
  before: unknown,
  after: unknown,
) {
  await client.query(
    `insert into crm.audit_logs
       (id, workspace_id, actor_type, actor_label, action, entity, entity_id, previous_values, new_values, changed_fields)
     values ($1, $2, 'user', $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
    [
      randomUUID(),
      user.uid,
      user.email ?? user.uid,
      action,
      entity,
      entityId,
      before ? JSON.stringify(before) : null,
      JSON.stringify(after),
      before ? ["package"] : [],
    ],
  );
}

/** Create or change a package. It must cost less than its parts and never less than their floors. */
export async function pricePackageSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const input = asRecord(body);
  const id = text(input.id);
  const sectorId = text(input.sectorId);
  const code = text(input.code);
  const nameAr = text(input.nameAr);
  const nameEn = text(input.nameEn) || nameAr;
  const summaryAr = text(input.summaryAr);
  const planId = text(input.planId) || null;
  const addonIds = Array.isArray(input.addonIds)
    ? [...new Set(input.addonIds.map(text).filter(Boolean))]
    : [];
  const price = whole(input.priceEgp);
  const floor = whole(input.floorEgp);
  const days = whole(input.deliveryDays);
  const isActive = input.isActive !== false;
  if (!sectorId) return fail(400, "Which market?", "no_market");
  if (!CODE.test(code)) return fail(400, "Use a short code of small letters, digits and dashes.", "invalid_code");
  if (!nameAr || nameAr.length > 120 || nameEn.length > 120) return fail(400, "A name of up to 120 letters.", "invalid_name");
  if (summaryAr.length > 600) return fail(400, "The summary is too long.", "too_long");
  if (!planId && !addonIds.length) return fail(400, "A package holds a plan, add-ons, or both.", "empty_package");
  if (addonIds.length > 20) return fail(400, "At most 20 add-ons.", "too_many_addons");
  if (price === null || price < 1 || price > 100_000_000) return fail(400, "A price in whole pounds.", "invalid_price");
  if (floor === null || floor < 1 || floor > price) return fail(400, "A floor in whole pounds, not above the price.", "invalid_floor");
  if (days === null || days < 1 || days > 365) return fail(400, "Delivery days from 1 to 365.", "invalid_days");
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;

  const client = await getDbPool().connect();
  try {
    await client.query("begin");
    const sector = await client.query("select 1 from crm.sectors where workspace_id = $1 and id = $2", [user.uid, sectorId]);
    if (!sector.rowCount) {
      await client.query("rollback");
      return fail(404, "No such market.", "not_found");
    }
    const list = await priceList(client);
    const parts = partsOf(planId, addonIds, list.plans, list.addons);
    if (parts.missing.length) {
      await client.query("rollback");
      return fail(400, `Not in the price list: ${parts.missing.join(", ")}.`, "unknown_part");
    }
    if (price >= parts.price) {
      await client.query("rollback");
      return fail(400, `A package costs less than its parts (${parts.price}).`, "not_cheaper");
    }
    if (floor < parts.floor) {
      await client.query("rollback");
      return fail(400, `The floor cannot go below the floors of its parts (${parts.floor}).`, "below_parts_floor");
    }
    const before = id
      ? await client.query("select * from crm.price_packages where workspace_id = $1 and id = $2 for update", [user.uid, id])
      : null;
    if (id && !before?.rowCount) {
      await client.query("rollback");
      return fail(404, "No such package.", "not_found");
    }
    const packageId = id || `${user.uid}_pkg_${randomUUID()}`;
    const clash = await client.query(
      "select 1 from crm.price_packages where workspace_id = $1 and sector_id = $2 and code = $3 and id <> $4",
      [user.uid, sectorId, code, packageId],
    );
    if (clash.rowCount) {
      await client.query("rollback");
      return fail(409, "Another package in this market has this code.", "duplicate_code");
    }
    const saved = await client.query(
      `insert into crm.price_packages
         (id, workspace_id, sector_id, code, name_ar, name_en, summary_ar, plan_id, addon_ids, price_egp, floor_egp, delivery_days, is_active)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       on conflict (id) do update set sector_id = excluded.sector_id, code = excluded.code, name_ar = excluded.name_ar,
         name_en = excluded.name_en, summary_ar = excluded.summary_ar, plan_id = excluded.plan_id,
         addon_ids = excluded.addon_ids, price_egp = excluded.price_egp, floor_egp = excluded.floor_egp,
         delivery_days = excluded.delivery_days, is_active = excluded.is_active, updated_at = now()
       where crm.price_packages.workspace_id = excluded.workspace_id
       returning id`,
      [packageId, user.uid, sectorId, code, nameAr, nameEn, summaryAr, planId, addonIds, price, floor, days, isActive],
    );
    if (!saved.rowCount) {
      await client.query("rollback");
      return fail(404, "No such package.", "not_found");
    }
    const after = { sectorId, code, nameAr, nameEn, planId, addonIds, priceEgp: price, floorEgp: floor, deliveryDays: days, isActive };
    await audit(client, user, "price_package_save", "price_package", packageId, before?.rows[0] ?? null, after);
    await client.query("commit");
    return { status: 200, body: { id: packageId, ...after, partsEgp: parts.price, partsFloorEgp: parts.floor, savingEgp: parts.price - price } };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Create or change an offer with a first and a last day. */
export async function pricePromotionSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const input = asRecord(body);
  const id = text(input.id);
  const sectorId = text(input.sectorId) || null;
  const packageId = text(input.packageId) || null;
  const code = text(input.code);
  const nameAr = text(input.nameAr);
  const kind = text(input.kind);
  const value = typeof input.value === "number" ? input.value : Number(text(input.value));
  const startsOn = text(input.startsOn);
  const endsOn = text(input.endsOn);
  const maxUses = input.maxUses === null || input.maxUses === undefined || input.maxUses === "" ? null : whole(input.maxUses);
  const conditions = Array.isArray(input.conditionsAr) ? input.conditionsAr.map(text).filter(Boolean) : [];
  const isActive = input.isActive !== false;
  if (!CODE.test(code)) return fail(400, "Use a short code of small letters, digits and dashes.", "invalid_code");
  if (!nameAr || nameAr.length > 120) return fail(400, "A name of up to 120 letters.", "invalid_name");
  if (kind !== "percent" && kind !== "amount") return fail(400, "A percentage or an amount.", "invalid_kind");
  if (!Number.isFinite(value) || value <= 0) return fail(400, "A value above zero.", "invalid_value");
  if (kind === "percent" && value > MAX_OFFER_PERCENT)
    return fail(400, `An offer takes at most ${MAX_OFFER_PERCENT}%.`, "over_max_percent");
  if (!DAY.test(startsOn) || !DAY.test(endsOn) || Number.isNaN(Date.parse(startsOn)) || Number.isNaN(Date.parse(endsOn)))
    return fail(400, "A first and a last day.", "invalid_dates");
  if (endsOn < startsOn) return fail(400, "The last day comes after the first.", "invalid_dates");
  if (maxUses !== null && (maxUses < 1 || maxUses > 10000)) return fail(400, "A cap from 1 to 10000 clients.", "invalid_cap");
  if (conditions.length > MAX_CONDITIONS || conditions.some((line) => line.length > MAX_CONDITION))
    return fail(400, "Up to 10 short conditions.", "too_long");
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;

  const client = await getDbPool().connect();
  try {
    await client.query("begin");
    if (sectorId) {
      const sector = await client.query("select 1 from crm.sectors where workspace_id = $1 and id = $2", [user.uid, sectorId]);
      if (!sector.rowCount) {
        await client.query("rollback");
        return fail(404, "No such market.", "not_found");
      }
    }
    if (packageId) {
      const held = await client.query<{ price_egp: number; floor_egp: number }>(
        "select price_egp, floor_egp from crm.price_packages where workspace_id = $1 and id = $2",
        [user.uid, packageId],
      );
      if (!held.rowCount) {
        await client.query("rollback");
        return fail(404, "No such package.", "not_found");
      }
      const { price_egp: price, floor_egp: floor } = held.rows[0]!;
      const after = kind === "percent" ? price - (price * value) / 100 : price - value;
      if (after < floor) {
        await client.query("rollback");
        return fail(400, `This offer takes the package below its floor of ${floor}.`, "below_floor");
      }
    }
    const before = id
      ? await client.query("select * from crm.price_promotions where workspace_id = $1 and id = $2 for update", [user.uid, id])
      : null;
    if (id && !before?.rowCount) {
      await client.query("rollback");
      return fail(404, "No such offer.", "not_found");
    }
    const promotionId = id || `${user.uid}_promo_${randomUUID()}`;
    const clash = await client.query(
      "select 1 from crm.price_promotions where workspace_id = $1 and code = $2 and id <> $3",
      [user.uid, code, promotionId],
    );
    if (clash.rowCount) {
      await client.query("rollback");
      return fail(409, "Another offer has this code.", "duplicate_code");
    }
    const saved = await client.query(
      `insert into crm.price_promotions
         (id, workspace_id, sector_id, package_id, code, name_ar, kind, value, starts_on, ends_on, max_uses, conditions_ar, is_active)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       on conflict (id) do update set sector_id = excluded.sector_id, package_id = excluded.package_id, code = excluded.code,
         name_ar = excluded.name_ar, kind = excluded.kind, value = excluded.value, starts_on = excluded.starts_on,
         ends_on = excluded.ends_on, max_uses = excluded.max_uses, conditions_ar = excluded.conditions_ar,
         is_active = excluded.is_active, updated_at = now()
       where crm.price_promotions.workspace_id = excluded.workspace_id
       returning id`,
      [promotionId, user.uid, sectorId, packageId, code, nameAr, kind, value, startsOn, endsOn, maxUses, conditions, isActive],
    );
    if (!saved.rowCount) {
      await client.query("rollback");
      return fail(404, "No such offer.", "not_found");
    }
    const after = { sectorId, packageId, code, nameAr, kind, value, startsOn, endsOn, maxUses, conditionsAr: conditions, isActive };
    await audit(client, user, "price_promotion_save", "price_promotion", promotionId, before?.rows[0] ?? null, after);
    await client.query("commit");
    return { status: 200, body: { id: promotionId, ...after } };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
