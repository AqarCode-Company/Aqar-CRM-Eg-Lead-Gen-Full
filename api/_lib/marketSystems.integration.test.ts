import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)("market systems (PostgreSQL)", () => {
  const wsA = `systems-a-${randomUUID()}`;
  const wsB = `systems-b-${randomUUID()}`;
  const as = (uid: string) => ({
    uid,
    email: `${uid}@example.invalid`,
    emailVerified: true,
  });
  const a = (name: string) => `${wsA}-${name}`;
  const b = (name: string) => `${wsB}-${name}`;
  let pool: ReturnType<typeof import("./db").getDbPool>;
  let api: typeof import("./marketSystems");

  type Map = {
    systems: {
      id: string;
      service: { id: string } | null;
      competitors: number | null;
    }[];
    pains: {
      id: string;
      size: number | null;
      clients: number | null;
      confirmed: number;
      denied: number;
    }[];
    needs: { id: string }[];
    updates: {
      id: string;
      deadlineOn: string | null;
      sourceUrl: string | null;
    }[];
    clients: number;
    competitorsReviewed: number;
  };
  const map = async (scope: Record<string, string>) => {
    const answer = await api.marketSystemsMap(as(wsA), scope);
    expect(answer.status).toBe(200);
    return answer.body as Map;
  };
  const code = (answer: { status: number; body: unknown }) => [
    answer.status,
    (answer.body as { code?: string }).code,
  ];

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import("./db")).getDbPool();
    api = await import("./marketSystems");
    for (const owner of [wsA, wsB]) {
      const own = (name: string) => `${owner}-${name}`;
      await pool.query(
        "insert into crm.workspaces (id, owner_id) values ($1, $1)",
        [owner],
      );
      await pool.query(
        `insert into crm.sectors (id, workspace_id, code, name_ar, name_en, level, parent_id) values
           ($2, $1, 'stays', 'إقامة', 'Stays', 'business', null), ($3, $1, 'small', 'صغيرة', 'Small', 'niche', $2),
           ($4, $1, 'hotels', 'فنادق', 'Hotels', 'type', $3), ($5, $1, 'clinics', 'عيادات', 'Clinics', 'type', null)`,
        [owner, own("stays"), own("small"), own("hotels"), own("clinics")],
      );
      await pool.query(
        "insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1, $2, 'EG', 'مصر', 'Egypt', 'EGP')",
        [own("eg"), owner],
      );
      await pool.query(
        `insert into crm.market_systems (id, workspace_id, sector_id, code, name_ar, name_en, category, stance, plan_id, capability, position) values
           ($2, $1, $4, 'site', 'موقع', 'Site', 'direct_sales', 'build', 'start', 'multilingual', 1),
           ($3, $1, $4, 'file', 'ملف', 'Guest file', 'compliance', 'later', null, null, 2)`,
        [owner, own("site"), own("file"), own("hotels")],
      );
      await pool.query(
        `insert into crm.market_pains (id, workspace_id, sector_id, system_id, pain, impact, spread, client_signal) values
           ($2, $1, $6, $5, 'no site', 5, 4, 'needs_site'), ($3, $1, $6, $5, 'no trust', 3, 2, null),
           ($4, $1, $7, null, 'clinic pain', 5, 5, null)`,
        [
          owner,
          own("p1"),
          own("p2"),
          own("p3"),
          own("site"),
          own("hotels"),
          own("clinics"),
        ],
      );
      await pool.query(
        `insert into crm.companies (id, workspace_id, sector_id, country_id, name_ar, normalized_name, website_status, is_demo) values
           ($2, $1, $5, $6, 'one', 'one', 'none', false), ($3, $1, $5, $6, 'two', 'two', 'active', false),
           ($4, $1, $5, $6, 'demo', 'demo', 'none', true)`,
        [owner, own("c1"), own("c2"), own("c3"), own("hotels"), own("eg")],
      );
    }
    await pool.query(
      "insert into crm.market_needs (id, workspace_id, sector_id, need, status) values ($2, $1, $4, 'fast', 'open'), ($3, $1, $4, 'done', 'met')",
      [wsA, a("n1"), a("n2"), a("hotels")],
    );
    await pool.query(
      "insert into crm.evidence_sources (id, workspace_id, url, title) values ($1, $2, 'https://example.invalid/law', 'Law')",
      [a("src"), wsA],
    );
    await pool.query(
      `insert into crm.market_updates (id, workspace_id, sector_id, kind, title, effective_on, deadline_on, source_id) values
         ($2, $1, $4, 'price', 'dearer', '2026-10-01', null, null), ($3, $1, $4, 'law', 'licence', null, '2027-07-01', $5)`,
      [wsA, a("u1"), a("u2"), a("hotels"), a("src")],
    );
    await pool.query(
      `insert into crm.competitors (id, workspace_id, display_name, normalized_name, country_code) values
         ($2, $1, 'Has', 'has', 'EG'), ($3, $1, 'Unread', 'unread', 'EG')`,
      [wsA, a("k1"), a("k2")],
    );
    await pool.query(
      `insert into crm.competitor_services (id, workspace_id, competitor_id, capability_flags) values
         ($2, $1, $4, '{"multilingual":{"state":"yes"}}'), ($3, $1, $5, '{"multilingual":{"state":"unknown"}}')`,
      [wsA, a("s1"), a("s2"), a("k1"), a("k2")],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(
        "delete from crm.workspaces where id = any($1::text[])",
        [[wsA, wsB]],
      );
      await (await import("./db")).closeDbPool();
    }
  });

  it("joins a market to its systems, services, pains and changes, counted from the records", async () => {
    const hotels = await map({ market: a("hotels"), place: a("eg") });
    expect(hotels.systems).toMatchObject([
      { id: a("site"), service: { kind: "plan", id: "start" }, competitors: 1 },
      { id: a("file"), service: null, competitors: null },
    ]);
    expect(hotels.pains).toMatchObject([
      { id: a("p1"), size: 20, clients: 1 },
      { id: a("p2"), size: 6, clients: null },
    ]);
    expect(hotels.needs.map((row) => row.id)).toEqual([a("n1")]);
    expect(hotels.updates).toMatchObject([
      {
        id: a("u2"),
        deadlineOn: "2027-07-01",
        sourceUrl: "https://example.invalid/law",
      },
      { id: a("u1"), deadlineOn: null },
    ]);
    expect(hotels).toMatchObject({ clients: 2, competitorsReviewed: 1 });

    expect((await map({ market: a("stays") })).systems).toHaveLength(2);
    expect(
      (await map({ market: a("clinics") })).pains.map((row) => row.id),
    ).toEqual([a("p3")]);
    expect(await map({ market: b("hotels") })).toMatchObject({
      systems: [],
      pains: [],
      clients: 0,
    });
  });

  it("shows on a type the systems and pains filed under its niche, and not another market's (BR-73)", async () => {
    await pool.query(
      `insert into crm.market_systems (id, workspace_id, sector_id, code, name_ar, name_en, category, stance, position)
         values ($2, $1, $3, 'shared', 'مشترك', 'Shared', 'messaging', 'build', 3)`,
      [wsA, a("shared"), a("small")],
    );
    await pool.query(
      "insert into crm.market_pains (id, workspace_id, sector_id, pain, impact, spread) values ($2, $1, $3, 'shared pain', 2, 2)",
      [wsA, a("p-shared"), a("small")],
    );
    try {
      const hotels = await map({ market: a("hotels") });
      expect(hotels.systems.map((row) => row.id)).toContain(a("shared"));
      expect(hotels.pains.map((row) => row.id)).toContain(a("p-shared"));
      const clinics = await map({ market: a("clinics") });
      expect(clinics.systems.map((row) => row.id)).not.toContain(a("shared"));
      expect(clinics.pains.map((row) => row.id)).not.toContain(a("p-shared"));
    } finally {
      await pool.query("delete from crm.market_pains where id = $1", [a("p-shared")]);
      await pool.query("delete from crm.market_systems where id = $1", [a("shared")]);
    }
  });

  it("marks the likely pains of a client and keeps what the client said", async () => {
    const pains = async (companyId: string) =>
      (
        (await api.companyPainsGet(as(wsA), { companyId })).body as {
          pains: { id: string; likely: boolean; state: string | null }[];
        }
      ).pains;
    expect(await pains(a("c1"))).toMatchObject([
      {
        id: a("p1"),
        likely: true,
        state: null,
        systemEn: "Site",
        service: { id: "start" },
      },
      { id: a("p2"), likely: false },
    ]);
    expect((await pains(a("c2")))[0]).toMatchObject({
      id: a("p1"),
      likely: false,
    });

    const set = (input: Record<string, unknown>, uid = wsA) =>
      api.companyPainSet(as(uid), {
        companyId: a("c1"),
        painId: a("p2"),
        ...input,
      });
    expect((await set({ state: "suspected" })).status).toBe(200);
    expect(
      (await set({ state: "confirmed", note: "said so on the phone" })).status,
    ).toBe(200);
    expect((await pains(a("c1")))[0]).toMatchObject({
      id: a("p2"),
      state: "confirmed",
      note: "said so on the phone",
    });
    expect((await map({ market: a("hotels") })).pains[1]).toMatchObject({
      confirmed: 1,
      denied: 0,
    });
    expect((await set({ state: "" })).status).toBe(200);
    expect((await pains(a("c1")))[1]).toMatchObject({
      id: a("p2"),
      state: null,
    });
    const trail = await pool.query(
      "select previous_values->>'state' as was, new_values->>'state' as now from crm.audit_logs where workspace_id = $1 and action = 'company_pain_set' order by created_at",
      [wsA],
    );
    expect(trail.rows).toEqual([
      { was: null, now: "suspected" },
      { was: "suspected", now: "confirmed" },
      { was: "confirmed", now: null },
    ]);

    expect(code(await set({ state: "maybe" }))).toEqual([400, "invalid_state"]);
    expect(
      code(await set({ state: "confirmed", note: "x".repeat(1001) })),
    ).toEqual([400, "too_long"]);
    expect(code(await set({ state: "confirmed", painId: a("p3") }))).toEqual([
      404,
      "not_found",
    ]);
    expect(code(await set({ state: "confirmed", painId: b("p1") }))).toEqual([
      404,
      "not_found",
    ]);
    expect(code(await set({ state: "confirmed" }, wsB))).toEqual([
      404,
      "not_found",
    ]);
    expect(
      code(await api.companyPainsGet(as(wsB), { companyId: a("c1") })),
    ).toEqual([404, "not_found"]);
  });

  it("turns a pain into one idea filed under its market, and refuses another workspace", async () => {
    const made = await api.painIdea(as(wsA), { painId: a("p2") });
    expect(made.status).toBe(200);
    const { ideaId, created } = made.body as {
      ideaId: string;
      created: boolean;
    };
    expect(created).toBe(true);
    const idea = await pool.query(
      "select title, problem_statement, origin, origin_detail, sector_id, priority from crm.ideas where workspace_id = $1 and id = $2",
      [wsA, ideaId],
    );
    expect(idea.rows[0]).toMatchObject({
      title: "no trust",
      problem_statement: "no trust",
      origin: "research_finding",
      origin_detail: `market_pain:${a("p2")}`,
      priority: 24,
    });
    // Two presses at once still make one idea.
    const again = await Promise.all([
      api.painIdea(as(wsA), { painId: a("p2") }),
      api.painIdea(as(wsA), { painId: a("p2") }),
    ]);
    expect(
      again.map(
        (answer) => answer.body as { ideaId: string; created: boolean },
      ),
    ).toEqual([
      { ideaId, created: false },
      { ideaId, created: false },
    ]);
    const map = (await api.marketSystemsMap(as(wsA), { market: a("hotels") }))
      .body as { pains: { id: string; ideaId: string | null }[] };
    expect(map.pains.find((pain) => pain.id === a("p2"))?.ideaId).toBe(ideaId);
    expect(code(await api.painIdea(as(wsB), { painId: a("p2") }))).toEqual([
      404,
      "not_found",
    ]);
    expect(code(await api.painIdea(as(wsA), {}))).toEqual([400, "no_pain"]);
  });

  it("adds selected hospitality candidates once without changing existing systems", async () => {
    const input = { market: a("hotels"), keys: ["pms", "booking"] };
    const first = await api.hospitalitySystemsAdd(as(wsA), input);
    expect(first).toEqual({ status: 200, body: { added: ["pms", "booking"], skipped: [] } });
    const second = await api.hospitalitySystemsAdd(as(wsA), input);
    expect(second).toEqual({ status: 200, body: { added: [], skipped: ["pms", "booking"] } });
    const result = await map({ market: a("hotels") });
    expect(result.systems.filter((row) => row.id && row.service === null)).toHaveLength(3);
    const rows = await pool.query(
      "select code, stance, plan_id, addon_id from crm.market_systems where workspace_id = $1 and sector_id = $2 and code like 'hospitality-%' order by code",
      [wsA, a("hotels")],
    );
    expect(rows.rows).toEqual([
      { code: "hospitality-booking", stance: "later", plan_id: null, addon_id: null },
      { code: "hospitality-pms", stance: "later", plan_id: null, addon_id: null },
    ]);
  });

  it("sizes a pain by what the clients said once enough of them answered", () => {
    expect(api.answeredSize({ impact: 5, confirmed: 1, denied: 1 })).toEqual({
      answeredSpread: null,
      answeredSize: null,
    });
    expect(api.answeredSize({ impact: 5, confirmed: 3, denied: 1 })).toEqual({
      answeredSpread: 4,
      answeredSize: 20,
    });
    expect(api.answeredSize({ impact: 4, confirmed: 0, denied: 3 })).toEqual({
      answeredSpread: 1,
      answeredSize: 4,
    });
    expect(api.answeredSize({ impact: null, confirmed: 3, denied: 0 })).toEqual(
      { answeredSpread: 5, answeredSize: null },
    );
  });
});
