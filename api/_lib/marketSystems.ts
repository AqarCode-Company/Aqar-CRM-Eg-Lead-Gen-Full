/**
 * What a market runs on, what hurts it, and what we sell for it, read as one linked map.
 *
 * Migration 0061 creates the tables. A system is the row everything meets at: pains and needs point
 * to it, it names the published plan or add-on that delivers it, and `capability` is the competitor
 * capability that matches it. Nothing that can be counted is stored: how many clients show a pain
 * comes from the companies, and who offers a system comes from the competitors, both for the market
 * and place that were asked for.
 *
 * Every statement is scoped by the authenticated workspace (`user.uid`), never by the request body.
 */
import { randomUUID } from "node:crypto";
import { HOSPITALITY_SYSTEMS, isHospitalitySystemKey } from '../../packages/contracts/src/hospitality-systems.js';
import { getDbPool, type AuthUser, type DbApiResult } from "./db.js";
import { competitorScopeClauses, marketAppliesClause, scopeClauses } from "./scope.js";
import { assertWritableWorkspace } from "./workspaceGuard.js";

const PAIN_STATES = ["suspected", "confirmed", "denied"] as const;
const MAX_NOTE = 1000;

/** The website states each client signal stands for. The same rule counts a market and marks a client. */
const SIGNAL_MATCHES = `case p.client_signal
  when 'needs_site' then c.website_status in ('none', 'ota_only', 'outdated')
  when 'platform_only' then c.website_status = 'ota_only'
  else false end`;

const SERVICE = `case
  when plan.id is not null then jsonb_build_object('kind', 'plan', 'id', plan.id, 'nameAr', plan.name_ar,
    'nameEn', plan.name_en, 'priceEgp', plan.price_egp, 'unit', null)
  when addon.id is not null then jsonb_build_object('kind', 'addon', 'id', addon.id, 'nameAr', addon.name_ar,
    'nameEn', addon.name_en, 'priceEgp', addon.price_egp, 'unit', addon.unit) end`;
const SERVICE_JOINS = `
  left join crm.website_pricing_plans plan on plan.id = s.plan_id
  left join crm.website_pricing_addons addon on addon.id = s.addon_id`;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function fail(status: number, error: string, code: string): DbApiResult {
  return { status, body: { error, code } };
}

/** Add selected research candidates to one market without changing existing records. */
export async function hospitalitySystemsAdd(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const market = text(payload.market);
  const keys = payload.keys;
  if (!market || market.length > 200 || !Array.isArray(keys) || !keys.length ||
      keys.length > Object.keys(HOSPITALITY_SYSTEMS).length || !keys.every(isHospitalitySystemKey)) {
    return fail(400, 'Choose a market and at least one candidate.', 'invalid_candidates');
  }
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const sector = await client.query('select 1 from crm.sectors where workspace_id = $1 and id = $2 for update', [user.uid, market]);
    if (!sector.rowCount) {
      await client.query('rollback');
      return fail(404, 'No such market.', 'not_found');
    }
    const applies = marketAppliesClause(market, 's', () => '$2').join(' and ');
    const existing = await client.query<{ code: string; name_ar: string; name_en: string }>(
      `select s.code, s.name_ar, s.name_en from crm.market_systems s where s.workspace_id = $1 and ${applies}`,
      [user.uid, market],
    );
    const added: string[] = [];
    const skipped: string[] = [];
    for (const key of new Set(keys)) {
      const item = HOSPITALITY_SYSTEMS[key];
      const code = `hospitality-${key}`;
      if (existing.rows.some((row) => row.code === code || row.name_ar === item.nameAr || row.name_en.toLowerCase() === item.nameEn.toLowerCase())) {
        skipped.push(key);
        continue;
      }
      await client.query(
        `with written as (
           insert into crm.market_systems (id, workspace_id, sector_id, code, name_ar, name_en, category, stance)
           values ($1, $2, $3, $4, $5, $6, $7, 'later') returning *
         ) insert into crm.audit_logs (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
           previous_values, new_values, changed_fields)
         select $8, workspace_id, 'user', $9, 'market_system_create', 'market_system', id,
           null, to_jsonb(written), array(select jsonb_object_keys(to_jsonb(written))) from written`,
        [randomUUID(), user.uid, market, code, item.nameAr, item.nameEn, item.category, randomUUID(), user.email ?? user.uid],
      );
      added.push(key);
    }
    await client.query('commit');
    return { status: 200, body: { added, skipped } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** The systems, pains, needs and changes of a market, with what the records of a place say about them. */
export async function marketSystemsMap(
  user: AuthUser,
  body: unknown,
): Promise<DbApiResult> {
  const scope = asRecord(body);
  const pool = getDbPool();
  const read = async (
    statement: (
      clause: (build: typeof scopeClauses, alias: string) => string,
    ) => string,
  ) => {
    const params: unknown[] = [user.uid];
    const sql = statement((build, alias) =>
      build(scope, alias, (value) => `$${params.push(value)}`)
        .map((part) => ` and ${part}`)
        .join(""),
    );
    return (await pool.query<Record<string, unknown>>(sql, params)).rows;
  };
  const market: typeof scopeClauses = (asked, alias, add) =>
    marketAppliesClause(asked.market, alias, add);

  const [systems, pains, needs, updates, clients, competitors] =
    await Promise.all([
      read(
        (clause) => `
        with offered as (
          select f.key as capability, count(distinct t.id)::int as competitors
            from crm.competitors t
            join crm.competitor_services held on held.workspace_id = t.workspace_id and held.competitor_id = t.id
           cross join lateral jsonb_each(held.capability_flags) f
           where t.workspace_id = $1 and t.is_deleted = false and f.value->>'state' = 'yes'${clause(competitorScopeClauses, "t")}
           group by f.key)
        select s.id, s.code, s.name_ar as "nameAr", s.name_en as "nameEn", s.category, s.summary, s.stance,
               ${SERVICE} as service,
               case when s.capability is not null then coalesce(offered.competitors, 0) end as competitors,
               (select count(*)::int from crm.solution_briefs b
                 where b.workspace_id = s.workspace_id and b.system_id = s.id and b.status <> 'archived') as solutions
          from crm.market_systems s${SERVICE_JOINS}
          left join offered on offered.capability = s.capability
         where s.workspace_id = $1 and s.is_active${clause(market, "s")}
         order by s.position, s.id`,
      ),
      read(
        (clause) => `
        select p.id, p.system_id as "systemId", p.pain, p.impact, p.spread, p.impact * p.spread as size,
               p.cost_impact as cost, p.our_answer as answer, p.how_to_spot as "howToSpot",
               case when p.client_signal is not null then (
                 select count(*)::int from crm.companies c
                  where c.workspace_id = $1 and c.is_deleted = false and c.is_demo = false and ${SIGNAL_MATCHES}${clause(scopeClauses, "c")})
               end as clients,
               (select count(*)::int from crm.company_pains r
                 where r.workspace_id = p.workspace_id and r.pain_id = p.id and r.state = 'confirmed') as confirmed,
               (select count(*)::int from crm.company_pains r
                 where r.workspace_id = p.workspace_id and r.pain_id = p.id and r.state = 'denied') as denied,
               (select i.id from crm.ideas i
                 where i.workspace_id = p.workspace_id and i.origin = 'research_finding'
                   and i.origin_detail = 'market_pain:' || p.id
                 order by i.created_at limit 1) as "ideaId"
          from crm.market_pains p
         where p.workspace_id = $1${clause(market, "p")}
         order by p.impact * p.spread desc nulls last, p.id`,
      ),
      read(
        (clause) => `
        select n.id, n.system_id as "systemId", n.need, n.gap from crm.market_needs n
         where n.workspace_id = $1 and n.status = 'open'${clause(market, "n")} order by n.id`,
      ),
      read(
        (clause) => `
        select u.id, u.system_id as "systemId", u.kind, u.title, u.effect,
               to_char(u.effective_on, 'YYYY-MM-DD') as "effectiveOn", to_char(u.deadline_on, 'YYYY-MM-DD') as "deadlineOn",
               source.url as "sourceUrl", coalesce(source.publisher, source.title) as "sourceName"
          from crm.market_updates u
          left join crm.evidence_sources source on source.workspace_id = u.workspace_id and source.id = u.source_id
         where u.workspace_id = $1${clause(market, "u")}
         order by u.deadline_on nulls last, u.effective_on desc nulls last, u.id`,
      ),
      read(
        (clause) => `
        select count(*)::int as total from crm.companies c
         where c.workspace_id = $1 and c.is_deleted = false and c.is_demo = false${clause(scopeClauses, "c")}`,
      ),
      // Only competitors whose capabilities somebody recorded: the rest say nothing about what they offer.
      read(
        (clause) => `
        select count(distinct t.id)::int as reviewed
          from crm.competitors t
          join crm.competitor_services held on held.workspace_id = t.workspace_id and held.competitor_id = t.id
         cross join lateral jsonb_each(held.capability_flags) f
         where t.workspace_id = $1 and t.is_deleted = false
           and coalesce(f.value->>'state', 'unknown') <> 'unknown'${clause(competitorScopeClauses, "t")}`,
      ),
    ]);
  return {
    status: 200,
    body: {
      systems,
      pains: pains.map((pain) => ({ ...pain, ...answeredSize(pain) })),
      needs,
      updates,
      clients: clients[0]?.total ?? 0,
      competitorsReviewed: competitors[0]?.reviewed ?? 0,
    },
  };
}

/** The pains of one client's market, which of them its record points to, and what was found out. */
export async function companyPainsGet(
  user: AuthUser,
  body: unknown,
): Promise<DbApiResult> {
  const companyId = text(asRecord(body).companyId);
  if (!companyId) return fail(400, "Which company?", "no_company");
  const pool = getDbPool();
  const found = await pool.query(
    "select 1 from crm.companies where workspace_id = $1 and id = $2 and is_deleted = false",
    [user.uid, companyId],
  );
  if (!found.rowCount) return fail(404, "No such company.", "not_found");
  const pains = await pool.query(
    `select p.id, p.pain, p.impact * p.spread as size, p.our_answer as answer, p.how_to_spot as "howToSpot",
            s.name_ar as "systemAr", s.name_en as "systemEn", ${SERVICE} as service,
            ${SIGNAL_MATCHES} as likely, r.state, coalesce(r.note, '') as note
       from crm.companies c
       join crm.sectors held on held.workspace_id = c.workspace_id and held.id = c.sector_id
       left join crm.sectors niche on niche.workspace_id = held.workspace_id and niche.id = held.parent_id
       join crm.market_pains p on p.workspace_id = c.workspace_id and p.sector_id in (held.id, held.parent_id, niche.parent_id)
       left join crm.market_systems s on s.workspace_id = p.workspace_id and s.id = p.system_id${SERVICE_JOINS}
       left join crm.company_pains r on r.workspace_id = c.workspace_id and r.company_id = c.id and r.pain_id = p.id
      where c.workspace_id = $1 and c.id = $2
      order by case r.state when 'confirmed' then 0 when 'suspected' then 1 when 'denied' then 3
                 else case when ${SIGNAL_MATCHES} then 1 else 2 end end,
               size desc nulls last, p.id`,
    [user.uid, companyId],
  );
  return { status: 200, body: { pains: pains.rows } };
}

/** Record what was found out about one pain at one client. An empty state takes the answer back. */
export async function companyPainSet(
  user: AuthUser,
  body: unknown,
): Promise<DbApiResult> {
  const payload = asRecord(body);
  const companyId = text(payload.companyId);
  const painId = text(payload.painId);
  const state = text(payload.state);
  const note = text(payload.note);
  if (!companyId) return fail(400, "Which company?", "no_company");
  if (!painId) return fail(400, "Which pain?", "no_pain");
  if (state && !(PAIN_STATES as readonly string[]).includes(state))
    return fail(400, "Unsupported answer.", "invalid_state");
  if (note.length > MAX_NOTE)
    return fail(400, "The note is too long.", "too_long");
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;

  const client = await getDbPool().connect();
  try {
    await client.query("begin");
    // The pain has to be one of the client's market, so a hotel is not given a clinic's problem. The
    // lock puts two answers given at once in order, so each audit entry names the one before it.
    const found = await client.query(
      `select 1 from crm.companies c
         join crm.sectors held on held.workspace_id = c.workspace_id and held.id = c.sector_id
         left join crm.sectors niche on niche.workspace_id = held.workspace_id and niche.id = held.parent_id
         join crm.market_pains p on p.workspace_id = c.workspace_id and p.sector_id in (held.id, held.parent_id, niche.parent_id)
        where c.workspace_id = $1 and c.id = $2 and c.is_deleted = false and p.id = $3
          for update of c`,
      [user.uid, companyId, painId],
    );
    if (!found.rowCount) {
      await client.query("rollback");
      return fail(
        404,
        "No such pain in the market of this company.",
        "not_found",
      );
    }
    const key = [user.uid, companyId, painId];
    const before = await client.query<{ state: string; note: string }>(
      "select state, note from crm.company_pains where workspace_id = $1 and company_id = $2 and pain_id = $3",
      key,
    );
    const actor = user.email ?? user.uid;
    if (state) {
      await client.query(
        `insert into crm.company_pains (workspace_id, company_id, pain_id, state, note, recorded_by)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (workspace_id, company_id, pain_id)
         do update set state = excluded.state, note = excluded.note, recorded_by = excluded.recorded_by, updated_at = now()`,
        [...key, state, note, actor],
      );
    } else {
      await client.query(
        "delete from crm.company_pains where workspace_id = $1 and company_id = $2 and pain_id = $3",
        key,
      );
    }
    await client.query(
      `insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id, previous_values, new_values, changed_fields)
       values ($1, $2, 'user', $3, 'company_pain_set', 'company', $4, $5::jsonb, $6::jsonb, $7)`,
      [
        randomUUID(),
        user.uid,
        actor,
        companyId,
        before.rows[0] ? JSON.stringify({ painId, ...before.rows[0] }) : null,
        JSON.stringify({ painId, state: state || null, note }),
        ["pain"],
      ],
    );
    await client.query("commit");
    return { status: 200, body: { painId, state: state || null, note } };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Answers needed before the clients' own word replaces the estimate of how widespread a pain is. */
export const ANSWERS_FOR_SPREAD = 3;

/**
 * How big a pain is by what clients said (BR-65): its impact stays the estimate, and its spread, 1 to
 * 5, becomes the share of asked clients who confirmed it. Until enough clients answered, there is none.
 */
export function answeredSize(pain: Record<string, unknown>): {
  answeredSpread: number | null;
  answeredSize: number | null;
} {
  const confirmed = Number(pain.confirmed ?? 0);
  const answered = confirmed + Number(pain.denied ?? 0);
  if (answered < ANSWERS_FOR_SPREAD)
    return { answeredSpread: null, answeredSize: null };
  const spread = Math.max(
    1,
    Math.min(5, Math.round(1 + (4 * confirmed) / answered)),
  );
  const impact =
    pain.impact === null || pain.impact === undefined
      ? null
      : Number(pain.impact);
  return {
    answeredSpread: spread,
    answeredSize: impact === null ? null : impact * spread,
  };
}

/**
 * Turn a pain of the market into an idea for Venture Studio (BR-65): one idea per pain, filed under
 * the pain's market, with the pain as its problem. Asking again returns the idea already made.
 */
export async function painIdea(
  user: AuthUser,
  body: unknown,
): Promise<DbApiResult> {
  const painId = text(asRecord(body).painId);
  if (!painId) return fail(400, "Which pain?", "no_pain");
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const client = await getDbPool().connect();
  try {
    await client.query("begin");
    // The lock puts two presses in order, so the second finds the idea the first made.
    const found = await client.query<{
      pain: string;
      impact: number | null;
      spread: number | null;
      answer: string | null;
      sector_id: string;
      is_type: boolean;
    }>(
      `select p.pain, p.impact, p.spread, p.our_answer as answer, p.sector_id, s.level = 'type' as is_type
         from crm.market_pains p
         join crm.sectors s on s.workspace_id = p.workspace_id and s.id = p.sector_id
        where p.workspace_id = $1 and p.id = $2
        for update of p`,
      [user.uid, painId],
    );
    const pain = found.rows[0];
    if (!pain) {
      await client.query("rollback");
      return fail(404, "No such pain.", "not_found");
    }
    const detail = `market_pain:${painId}`;
    const held = await client.query<{ id: string }>(
      `select id from crm.ideas where workspace_id = $1 and origin = 'research_finding' and origin_detail = $2
        order by created_at limit 1`,
      [user.uid, detail],
    );
    if (held.rows[0]) {
      await client.query("commit");
      return { status: 200, body: { ideaId: held.rows[0].id, created: false } };
    }
    const id = randomUUID();
    // Size is at most 25 (impact and spread of 1 to 5), so four times it is a priority out of 100.
    const priority =
      pain.impact && pain.spread
        ? Math.min(100, pain.impact * pain.spread * 4)
        : 0;
    await client.query(
      `insert into crm.ideas (id, workspace_id, title, problem_statement, summary, origin, origin_detail, sector_id, priority)
       values ($1, $2, $3, $4, $5, 'research_finding', $6, $7, $8)`,
      [
        id,
        user.uid,
        pain.pain.slice(0, 160),
        pain.pain,
        pain.answer,
        detail,
        pain.is_type ? pain.sector_id : null,
        priority,
      ],
    );
    await client.query("commit");
    return { status: 200, body: { ideaId: id, created: true } };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
