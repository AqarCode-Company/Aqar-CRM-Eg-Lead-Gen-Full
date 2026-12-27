import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)("market pricing (PostgreSQL)", () => {
  const wsA = `pricing-a-${randomUUID()}`;
  const wsB = `pricing-b-${randomUUID()}`;
  const as = (uid: string) => ({ uid, email: `${uid}@example.invalid`, emailVerified: true });
  const a = (name: string) => `${wsA}-${name}`;
  const b = (name: string) => `${wsB}-${name}`;
  let pool: ReturnType<typeof import("./db").getDbPool>;
  let api: typeof import("./marketPricing");
  const code = (answer: { status: number; body: unknown }) => [answer.status, (answer.body as { code?: string }).code];

  // Start 12,900 (floor 7,000) + on-page SEO 4,000 (floor 3,000) + integrations 5,000 (floor 3,000).
  const whatsappPackage = {
    sectorId: "",
    code: "whatsapp",
    nameAr: "طلب بالواتساب",
    planId: "start",
    addonIds: ["addon:seo-onpage", "addon:integrations"],
    priceEgp: 19500,
    floorEgp: 15000,
    deliveryDays: 16,
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import("./db")).getDbPool();
    api = await import("./marketPricing");
    for (const owner of [wsA, wsB]) {
      const own = (name: string) => `${owner}-${name}`;
      await pool.query("insert into crm.workspaces (id, owner_id) values ($1, $1)", [owner]);
      await pool.query(
        "insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1, $2, 'hotels', 'فنادق', 'Hotels')",
        [own("hotels"), owner],
      );
      await pool.query(
        `insert into crm.market_systems (id, workspace_id, sector_id, code, name_ar, name_en, category, stance, plan_id)
         values ($1, $2, $3, 'site', 'موقع', 'Site', 'direct_sales', 'build', 'start')`,
        [own("site"), owner, own("hotels")],
      );
    }
    for (const [id, name] of [["one", "One"], ["two", "Two"], ["three", "Three"], ["four", "Four"]] as const) {
      await pool.query("insert into crm.competitors (id, workspace_id, display_name, normalized_name) values ($1, $2, $3, lower($3))", [a(id), wsA, name]);
    }
    const price = (id: string, competitor: string, unit: string, amount: number | null, currency: string | null, extra = "") =>
      pool.query(
        `insert into crm.competitor_pricing_observations
           (id, workspace_id, competitor_id, system_id, price_unit, amount_min, currency${extra ? ", regular_amount" : ""})
         values ($1, $2, $3, $4, $5, $6, $7${extra ? ", " + extra : ""})`,
        [a(id), wsA, a(competitor), a("site"), unit, amount, currency],
      );
    await price("p1", "one", "one_time", 10000, "EGP");
    await price("p2", "two", "one_time", 26000, "EGP");
    await price("p3", "three", "monthly", 349, "EGP", "699");
    await price("p4", "four", "one_time", 2000, "USD");
    await price("p5", "four", "on_request", null, null);
    await pool.query(
      "insert into crm.competitor_pricing_observations (id, workspace_id, competitor_id, system_id, price_unit) values ($1, $2, $3, $4, 'free')",
      [a("p6"), wsA, a("one"), a("site")],
    );
    whatsappPackage.sectorId = a("hotels");
  });

  afterAll(async () => {
    if (!pool) return;
    for (const owner of [wsA, wsB]) {
      for (const table of [
        "crm.audit_logs",
        "crm.price_promotions",
        "crm.price_packages",
        "crm.competitor_pricing_observations",
        "crm.competitors",
        "crm.market_systems",
        "crm.sectors",
        "crm.workspaces",
      ]) {
        await pool.query(`delete from ${table} where ${table === "crm.workspaces" ? "id" : "workspace_id"} = $1`, [owner]);
      }
    }
  });

  it("compares prices of one system within one unit and keeps dollars apart", async () => {
    const answer = await api.marketPricingMap(as(wsA), { market: a("hotels") });
    expect(answer.status).toBe(200);
    const body = answer.body as {
      systems: {
        id: string;
        service: { priceEgp: number; unit: string } | null;
        units: { unit: string; count: number; min: number; median: number; max: number }[];
        foreign: { currency: string; amount: number }[];
        position: string | null;
        competitorsPriced: number;
        competitorsOnRequest: number;
        competitorsFree: number;
        offers: { regular: number; amount: number | null }[];
      }[];
      unassignedPrices: number;
    };
    const site = body.systems.find((system) => system.id === a("site"))!;
    expect(site.service).toMatchObject({ priceEgp: 12900, unit: "one_time" });
    expect(site.units.find((unit) => unit.unit === "one_time")).toMatchObject({ count: 2, min: 10000, median: 18000, max: 26000 });
    expect(site.units.find((unit) => unit.unit === "monthly")).toMatchObject({ count: 1, min: 349 });
    expect(site.foreign).toEqual([expect.objectContaining({ currency: "USD", amount: 2000 })]);
    expect(site.position).toBe("middle");
    expect(site.competitorsPriced).toBe(4);
    expect(site.competitorsOnRequest).toBe(1);
    expect(site.competitorsFree).toBe(1);
    expect(site.offers).toEqual([expect.objectContaining({ regular: 699, amount: 349 })]);
  });

  it("never shows another workspace's systems or prices", async () => {
    const answer = await api.marketPricingMap(as(wsB), {});
    const body = answer.body as { systems: { id: string; prices: unknown[] }[] };
    expect(body.systems.map((system) => system.id)).toEqual([b("site")]);
    expect(body.systems[0]!.prices).toEqual([]);
  });

  it("saves a package below its parts and refuses one that is not", async () => {
    const saved = await api.pricePackageSave(as(wsA), whatsappPackage);
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ partsEgp: 21900, partsFloorEgp: 13000, savingEgp: 2400 });
    expect(code(await api.pricePackageSave(as(wsA), { ...whatsappPackage, code: "x1", priceEgp: 21900 }))).toEqual([400, "not_cheaper"]);
    expect(code(await api.pricePackageSave(as(wsA), { ...whatsappPackage, code: "x2", floorEgp: 12000 }))).toEqual([400, "below_parts_floor"]);
    expect(code(await api.pricePackageSave(as(wsA), { ...whatsappPackage, code: "x3", addonIds: ["addon:nope"] }))).toEqual([400, "unknown_part"]);
    expect(code(await api.pricePackageSave(as(wsA), whatsappPackage))).toEqual([409, "duplicate_code"]);
    expect(code(await api.pricePackageSave(as(wsA), { ...whatsappPackage, code: "x4", sectorId: b("hotels") }))).toEqual([404, "not_found"]);
    const map = (await api.marketPricingMap(as(wsA), {})).body as { packages: { code: string; savingEgp: number }[] };
    expect(map.packages).toEqual([expect.objectContaining({ code: "whatsapp", savingEgp: 2400 })]);
    const logged = await pool.query("select count(*)::int as n from crm.audit_logs where workspace_id = $1 and action = 'price_package_save'", [wsA]);
    expect(logged.rows[0].n).toBe(1);
  });

  it("keeps an offer within its days, the maximum and the package floor", async () => {
    const pkg = await pool.query<{ id: string }>("select id from crm.price_packages where workspace_id = $1 and code = 'whatsapp'", [wsA]);
    const offer = {
      code: "coast-2027",
      nameAr: "قبل موسم الساحل",
      kind: "percent",
      value: 10,
      startsOn: "2027-03-01",
      endsOn: "2027-04-30",
      sectorId: a("hotels"),
      packageId: pkg.rows[0]!.id,
    };
    expect((await api.pricePromotionSave(as(wsA), offer)).status).toBe(200);
    expect(code(await api.pricePromotionSave(as(wsA), { ...offer, code: "p1", value: 25 }))).toEqual([400, "over_max_percent"]);
    expect(code(await api.pricePromotionSave(as(wsA), { ...offer, code: "p2", kind: "amount", value: 5000 }))).toEqual([400, "below_floor"]);
    expect(code(await api.pricePromotionSave(as(wsA), { ...offer, code: "p3", endsOn: "2027-02-01" }))).toEqual([400, "invalid_dates"]);
    expect(code(await api.pricePromotionSave(as(wsA), offer))).toEqual([409, "duplicate_code"]);
    expect(code(await api.pricePromotionSave(as(wsB), { ...offer, sectorId: null }))).toEqual([404, "not_found"]);
    const map = (await api.marketPricingMap(as(wsA), {})).body as { promotions: { code: string; state: string }[] };
    expect(map.promotions).toEqual([expect.objectContaining({ code: "coast-2027", state: "upcoming" })]);
  });
});
