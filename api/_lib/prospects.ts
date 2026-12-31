/**
 * The prospects view: where the whole base sits, and moving one record between the four states he
 * thinks in, on top of the eight stages the data already has.
 *
 * Nothing here invents a new field. The four buckets are a grouping over crm.companies.current_stage_code
 * and crm.opportunities.stage_code, both of which hold real pipeline_stages codes; a move writes one of
 * those codes in both tables, so the pipeline screens and this one agree on every deal still in play.
 * A deal already won keeps its stage: it is changed from the opportunities screen, never from here.
 */
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { stageProbability } from '../../packages/contracts/src/opportunity-stage.js';
import { competitorScopeClauses, parsePlace, scopeClauses } from './scope.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

/** His four words, over the eight stage codes. Changing a bucket is this constant and nothing else. */
export const PROSPECT_BUCKETS = {
  likely: { codes: ['new'], label: 'محتمل' },
  responded: { codes: ['contacted', 'qualified', 'proposal_demo', 'negotiation'], label: 'رد' },
  implemented: { codes: ['won'], label: 'تنفيذ' },
  excluded: { codes: ['lost', 'deferred'], label: 'مستبعد' },
} as const;

export type ProspectBucket = keyof typeof PROSPECT_BUCKETS;

export const PROSPECT_BUCKET_ORDER: ProspectBucket[] = ['likely', 'responded', 'implemented', 'excluded'];

/** Every stage code the view may write. */
export function allStageCodes(): string[] {
  return Object.values(PROSPECT_BUCKETS).flatMap((bucket) => [...bucket.codes]);
}

/** Which bucket a stage code falls in, or null for a code this view does not own. */
export function bucketOf(stageCode: string | null | undefined): ProspectBucket | null {
  if (!stageCode) return null;
  for (const key of PROSPECT_BUCKET_ORDER) {
    if ((PROSPECT_BUCKETS[key].codes as readonly string[]).includes(stageCode)) return key;
  }
  return null;
}

function text(value: unknown, max = 200): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * An identifier is passed through as the database holds it.
 *
 * Trimming one turns it into a different id: the count beside an option is read from the row the
 * database has, so a filter that arrives with a stray space must compare with that same value or
 * the list comes back empty while the count still says it has records.
 */
function identifier(value: unknown, max = 200): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export interface Filters {
  bucket: ProspectBucket | null;
  governorateId: string;
  sourceId: string;
  website: 'yes' | 'no' | 'stale' | '';
  lastContact: 'never' | '7' | '30' | '90' | '';
  search: string;
  /** The market and the place picked in the header. */
  market?: string;
  place?: string;
}

function readFilters(body: Record<string, unknown>): Filters {
  const bucketRaw = text(body.bucket, 20);
  const bucket = (PROSPECT_BUCKET_ORDER as string[]).includes(bucketRaw) ? (bucketRaw as ProspectBucket) : null;
  const website = text(body.website, 10);
  const lastContact = text(body.lastContact, 10);
  return {
    bucket,
    governorateId: identifier(body.governorateId, 80),
    sourceId: identifier(body.sourceId, 80),
    website: website === 'yes' || website === 'no' || website === 'stale' ? website : '',
    lastContact:
      lastContact === 'never' || lastContact === '7' || lastContact === '30' || lastContact === '90' ? lastContact : '',
    search: text(body.search, 120),
    market: identifier(body.market),
    place: identifier(body.place),
  };
}

/**
 * The where clause and its parameters, shared by the count and the page so they cannot disagree.
 *
 * `except` drops one dimension, which is what a facet needs: the count beside a governorate answers
 * "how many would I see if I picked this one", so it is read under every filter except its own.
 */
export type Facet = 'governorateId' | 'sourceId';

export function prospectWhere(
  user: AuthUser,
  filters: Filters,
  except?: Facet,
): { sql: string; params: unknown[] } {
  const params: unknown[] = [user.uid];
  // A demo project is marked as one and never counted as a prospect: his four states describe real
  // clients, and a demo inside them would inflate the funnel he reads.
  const parts = ['c.workspace_id = $1', 'c.is_deleted = false', 'c.is_demo = false'];
  parts.push(...scopeClauses(filters, 'c', (value) => `$${params.push(value)}`));
  if (filters.bucket) {
    params.push([...PROSPECT_BUCKETS[filters.bucket].codes]);
    parts.push(`coalesce(c.current_stage_code, 'new') = any($${params.length}::text[])`);
  }
  if (filters.governorateId && except !== 'governorateId') {
    params.push(filters.governorateId);
    parts.push(`c.governorate_id = $${params.length}`);
  }
  if (filters.sourceId && except !== 'sourceId') {
    params.push(filters.sourceId);
    parts.push(`c.source_id = $${params.length}`);
  }
  if (filters.website === 'yes') parts.push(`btrim(coalesce(c.website, '')) <> ''`);
  if (filters.website === 'no') parts.push(`btrim(coalesce(c.website, '')) = ''`);
  if (filters.website === 'stale') parts.push(`c.website_status in ('outdated', 'none', 'unknown')`);
  if (filters.lastContact === 'never') parts.push('c.last_contact_at is null');
  if (filters.lastContact === '7' || filters.lastContact === '30' || filters.lastContact === '90') {
    parts.push(`c.last_contact_at >= now() - interval '${filters.lastContact} days'`);
  }
  if (filters.search) {
    params.push(`%${filters.search.toLowerCase()}%`);
    parts.push(`(lower(coalesce(c.name_ar, '')) like $${params.length} or lower(coalesce(c.name_en, '')) like $${params.length})`);
  }
  return { sql: parts.join(' and '), params };
}

/** The clause the count and the page use; nothing may read a different one. */
function whereFor(user: AuthUser, filters: Filters): { sql: string; params: unknown[] } {
  return prospectWhere(user, filters);
}

/** The funnel: how many rows sit in each of the four states, under the current filters. */
export async function prospectsOverview(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const filters = readFilters(record(body));
  const { sql, params } = whereFor(user, filters);
  const pool = getDbPool();
  const counts = await pool.query<{ stage: string; n: string }>(
    `select coalesce(c.current_stage_code, 'new') as stage, count(*)::text as n
       from crm.companies c
      where ${sql}
      group by 1`,
    params,
  );
  const byBucket: Record<string, number> = { likely: 0, responded: 0, implemented: 0, excluded: 0 };
  const byStage: Record<string, number> = {};
  let total = 0;
  for (const row of counts.rows) {
    const n = Number(row.n);
    total += n;
    byStage[row.stage] = n;
    const bucket = bucketOf(row.stage);
    if (bucket) byBucket[bucket] += n;
  }
  // The two dropdowns are read under every filter except their own dimension, so the number beside
  // an option is exactly the number of rows picking it would show. Before this they were counted
  // with no filters at all, and the list under them could be empty while the badge still claimed
  // its records: the count and the query have to be one query.
  const govWhere = prospectWhere(user, filters, 'governorateId');
  const srcWhere = prospectWhere(user, filters, 'sourceId');
  const [governorates, sources] = await Promise.all([
    pool.query<{ id: string; label: string; n: string }>(
      `select g.id, coalesce(g.name_ar, g.name_en, g.id) as label, count(c.id)::text as n
         from crm.companies c
         join crm.regions g on g.id = c.governorate_id and g.workspace_id = c.workspace_id
        where ${govWhere.sql}
        group by 1, 2
        order by count(c.id) desc
        limit 60`,
      govWhere.params,
    ),
    pool.query<{ id: string; label: string; n: string }>(
      `select s.id, coalesce(s.name_ar, s.name_en, s.code, s.id) as label, count(c.id)::text as n
         from crm.companies c
         join crm.sources s on s.id = c.source_id and s.workspace_id = c.workspace_id
        where ${srcWhere.sql}
        group by 1, 2
        order by count(c.id) desc
        limit 30`,
      srcWhere.params,
    ),
  ]);
  // An option the reader has already picked stays in its own list even when nothing under it is left
  // to count: a filter whose control says "all governorates" while it is still narrowing the list is
  // the same lie as a badge that claims records the list does not return.
  const keepSelected = async <T extends { id: string; label: string; count: number }>(
    rows: T[],
    selectedId: string,
    loadLabel: () => Promise<string | null>,
  ): Promise<T[]> => {
    if (!selectedId || rows.some((row) => row.id === selectedId)) return rows;
    const label = await loadLabel();
    if (label === null) return rows;
    return [{ id: selectedId, label, count: 0 } as T, ...rows];
  };
  const governorateRows = await keepSelected(
    governorates.rows.map((row) => ({ id: row.id, label: row.label, count: Number(row.n) })),
    filters.governorateId,
    async () => {
      const found = await pool.query<{ label: string }>(
        'select coalesce(name_ar, name_en, id) as label from crm.regions where id = $1 and workspace_id = $2 limit 1',
        [filters.governorateId, user.uid],
      );
      return found.rows[0]?.label ?? null;
    },
  );
  const sourceRows = await keepSelected(
    sources.rows.map((row) => ({ id: row.id, label: row.label, count: Number(row.n) })),
    filters.sourceId,
    async () => {
      const found = await pool.query<{ label: string }>(
        'select coalesce(name_ar, name_en, code, id) as label from crm.sources where id = $1 and workspace_id = $2 limit 1',
        [filters.sourceId, user.uid],
      );
      return found.rows[0]?.label ?? null;
    },
  );
  return {
    status: 200,
    body: {
      total,
      buckets: PROSPECT_BUCKET_ORDER.map((key) => ({
        key,
        label: PROSPECT_BUCKETS[key].label,
        codes: [...PROSPECT_BUCKETS[key].codes],
        count: byBucket[key] ?? 0,
      })),
      stages: byStage,
      governorates: governorateRows,
      sources: sourceRows,
    },
  };
}

/** A company somebody really spoke to: a finished or logged conversation, a contact date, or a stage past the first. */
export const CONTACTED = `(
  coalesce(c.current_stage_code, 'new') <> 'new'
  or c.last_contact_at is not null
  or exists (
    select 1 from crm.activities a
     where a.workspace_id = c.workspace_id and a.company_id = c.id and a.is_completed
       and a.type in ('call', 'whatsapp', 'email', 'meeting'))
  or exists (
    select 1 from crm.comms_events e
     where e.workspace_id = c.workspace_id and e.company_id = c.id and e.channel <> 'note'))`;

interface CoverageRow {
  direction: string | null;
  place: string | null;
  name_ar: string | null;
  name_en: string | null;
  total: number;
  contacted: number;
  need: number;
  ready: number;
}

/**
 * How promising a part is beside the others, out of 100: 60 for how much work waits in it against the
 * busiest part, 40 for the share of its companies that need a site. A part with nobody left to call
 * scores 0. It ranks the parts of one place and is not comparable between two places.
 *
 * Competitors are not in it: a part with none recorded may simply not have been studied.
 */
export function opportunityScore(part: { total: number; need: number; ready: number }, busiest: number): number {
  if (part.ready === 0) return 0;
  return Math.round((60 * part.ready) / busiest + (40 * part.need) / part.total);
}

/** How many recorded competitors work in each place, by the rule the competitor directory lists them under. */
async function competitorsIn(workspaceId: string, places: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const parsed = places.map((place) => ({ place, ...parsePlace(place) }));
  await Promise.all(
    [parsed.filter((row) => row.direction), parsed.filter((row) => !row.direction)].map(async (group) => {
      const sample = group[0];
      if (!sample) return;
      // One statement for the whole group: the clause reads each place from the list, not from a parameter.
      const columns = ['picked_place.id', 'picked_place.direction'];
      const clauses = competitorScopeClauses(sample, 't', () => columns.shift() ?? 'null');
      const rows = await getDbPool().query<{ place: string; n: number }>(
        `select picked_place.place, count(*)::int as n
           from unnest($2::text[], $3::text[], $4::text[]) as picked_place (place, id, direction)
           join crm.competitors t on ${['t.workspace_id = $1', 't.is_deleted = false', ...clauses].join(' and ')}
          group by 1`,
        [workspaceId, group.map((row) => row.place), group.map((row) => row.id), group.map((row) => row.direction)],
      );
      for (const row of rows.rows) counts.set(row.place, row.n);
    }),
  );
  return counts;
}

/**
 * How much of a place has been worked, and where inside it to go next.
 *
 * The rows are one level below the place in force: the directions of a country, the governorates of
 * a direction, the cities of a governorate, the areas of a city. `ready` counts the companies nobody
 * has spoken to yet that need a site and can be phoned, which is the work waiting there. Parts still
 * under half contacted come first, the most promising at the top.
 *
 * A company whose city was only ever typed as text is grouped by that text, with no place to open.
 */
export async function prospectsCoverage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const scope = record(body);
  const params: unknown[] = [user.uid];
  const add = (value: unknown) => `$${params.push(value)}`;
  const clauses = scopeClauses(scope, 'c', add);
  const pool = getDbPool();
  const { id, direction } = parsePlace(scope.place);
  const region =
    id && !direction
      ? (await pool.query<{ level: string }>('select level from crm.regions where workspace_id = $1 and id = $2', [user.uid, id]))
          .rows[0]
      : undefined;
  // `chain` is the governorate, the city and the area of a company, however deep it was filed.
  const depth = region ? { governorate: 2, city: 3, area: 4 }[region.level] ?? 4 : direction ? 1 : 0;
  const rows = await pool.query<CoverageRow>(
    `with placed as (
       select c.country_id, nullif(btrim(c.region_label), '') as typed,
              array_remove(array[top.id, up.id, r.id], null) as chain,
              ${CONTACTED} as contacted,
              coalesce(c.website_status in ('none', 'ota_only', 'outdated'), false) as needy,
              btrim(coalesce(c.phone_e164, c.phone, '')) <> '' as phoned
         from crm.companies c
         left join crm.regions r on r.workspace_id = c.workspace_id and r.id = coalesce(c.area_id, c.city_id, c.governorate_id)
         left join crm.regions up on up.workspace_id = c.workspace_id and up.id = r.parent_id
         left join crm.regions top on top.workspace_id = c.workspace_id and top.id = up.parent_id
        where ${['c.workspace_id = $1', 'c.is_deleted = false', 'c.is_demo = false', ...clauses].join(' and ')}
     ), parts as (
       select ${
         depth === 0
           ? `g.direction, coalesce(g.country_id, p.country_id) as place, null::text as typed`
           : `null::text as direction, p.chain[${depth}] as place, case when p.chain[${depth}] is null then p.typed end as typed`
       }, p.contacted, p.needy, p.phoned
         from placed p
         left join crm.regions g on g.workspace_id = $1 and g.id = p.chain[1]
     )
     select part.direction,
            case when part.direction is null then part.place else part.place || ':' || part.direction end as place,
            coalesce(named.name_ar, country.name_ar, part.typed) as name_ar,
            coalesce(named.name_en, country.name_en, part.typed) as name_en,
            count(*)::int as total,
            count(*) filter (where part.contacted)::int as contacted,
            count(*) filter (where part.needy)::int as need,
            count(*) filter (where part.needy and part.phoned and not part.contacted)::int as ready
       from parts part
       left join crm.regions named on named.workspace_id = $1 and named.id = part.place
       left join crm.countries country on country.workspace_id = $1 and country.id = part.place
      group by 1, 2, 3, 4
      order by total desc, name_ar`,
    params,
  );
  const competitors = await competitorsIn(user.uid, rows.rows.flatMap((row) => row.place ?? []));
  const busiest = Math.max(0, ...rows.rows.map((row) => row.ready));
  const reached = (row: CoverageRow) => Number(row.contacted * 2 >= row.total);
  const parts = rows.rows
    .map((row) => ({ ...row, score: opportunityScore(row, busiest) }))
    .sort((a, b) => reached(a) - reached(b) || b.score - a.score || b.ready - a.ready);
  const sum = (key: 'total' | 'contacted') => rows.rows.reduce((all, row) => all + row[key], 0);
  return {
    status: 200,
    body: {
      total: sum('total'),
      contacted: sum('contacted'),
      parts: parts.map((row) => ({
        place: row.place,
        direction: row.direction,
        nameAr: row.name_ar,
        nameEn: row.name_en,
        total: row.total,
        contacted: row.contacted,
        need: row.need,
        ready: row.ready,
        competitors: row.place ? (competitors.get(row.place) ?? 0) : null,
        score: row.score,
      })),
    },
  };
}

/** One page of the list, with the same filters the funnel was counted under. */
export async function prospectsList(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = record(body);
  const filters = readFilters(payload);
  const pageSize = Math.min(Math.max(Number(payload.pageSize) || 25, 1), 100);
  const page = Math.min(Math.max(Number(payload.page) || 1, 1), 100_000);
  const { sql, params } = whereFor(user, filters);
  const pool = getDbPool();
  const countResult = await pool.query<{ n: string }>(
    `select count(*)::text as n from crm.companies c where ${sql}`,
    params,
  );
  const pageParams = [...params, pageSize, (page - 1) * pageSize];
  const rows = await pool.query<{
    id: string;
    name: string;
    region: string | null;
    source: string | null;
    website: string | null;
    website_status: string | null;
    phone: string | null;
    stage: string;
    last_contact_at: string | null;
    next_action: string | null;
    next_action_due_at: string | null;
  }>(
    `select c.id,
            coalesce(nullif(btrim(coalesce(c.name_ar, '')), ''), c.name_en, c.id) as name,
            coalesce(c.region_label, r.name_ar, r.name_en) as region,
            coalesce(s.name_ar, s.name_en, s.code) as source,
            c.website,
            c.website_status,
            c.phone,
            coalesce(c.current_stage_code, 'new') as stage,
            c.last_contact_at,
            c.next_action,
            c.next_action_due_at
       from crm.companies c
       left join crm.regions r on r.id = coalesce(c.area_id, c.city_id, c.governorate_id) and r.workspace_id = c.workspace_id
       left join crm.sources s on s.id = c.source_id and s.workspace_id = c.workspace_id
      where ${sql}
      order by coalesce(c.last_contact_at, c.updated_at) desc, c.id
      limit $${pageParams.length - 1} offset $${pageParams.length}`,
    pageParams,
  );
  const total = Number(countResult.rows[0]?.n ?? 0);
  return {
    status: 200,
    body: {
      total,
      page,
      pageSize,
      hasMore: page * pageSize < total,
      items: rows.rows.map((row) => ({
        id: row.id,
        name: row.name,
        region: row.region,
        source: row.source,
        hasWebsite: Boolean(row.website && row.website.trim()),
        websiteStatus: row.website_status,
        phone: row.phone,
        stageCode: row.stage,
        bucket: bucketOf(row.stage),
        lastContactAt: row.last_contact_at,
        nextAction: row.next_action,
        nextActionDueAt: row.next_action_due_at,
      })),
    },
  };
}

/**
 * Move one record to another stage. The stage code must belong to the company's own sector, because
 * the vocabulary is per sector; the company row and its opportunities are written together so the
 * pipeline and this view cannot drift apart. Won opportunities are left as they are.
 */
export async function prospectSetStage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = record(body);
  const companyId = text(payload.companyId, 80);
  const stageCode = text(payload.stageCode, 40);
  // Malformed input is refused before anything touches the database, as it always was. The demo
  // guard comes next, before the first read of tenant data, so a demo workspace cannot move a
  // company's stage through this door.
  if (!companyId) return { status: 400, body: { code: 'no_company', error: 'Which prospect?' } };
  if (!allStageCodes().includes(stageCode)) {
    return { status: 400, body: { code: 'bad_stage', error: 'That is not a stage this view can set.' } };
  }
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const pool = getDbPool();
  const company = await pool.query<{ id: string; sector_id: string | null }>(
    'select id, sector_id from crm.companies where id = $1 and workspace_id = $2 and is_deleted = false',
    [companyId, user.uid],
  );
  if (!company.rowCount) return { status: 404, body: { code: 'not_found', error: 'No such prospect.' } };
  const sectorId = company.rows[0].sector_id;
  const stage = await pool.query<{ id: string; outcome_type: string | null }>(
    `select id, outcome_type from crm.pipeline_stages
      where workspace_id = $1 and code = $2 and ($3::text is null or sector_id = $3)
      limit 1`,
    [user.uid, stageCode, sectorId],
  );
  if (!stage.rowCount) {
    return { status: 400, body: { code: 'bad_stage', error: 'That stage does not exist for this prospect\'s sector.' } };
  }
  const outcomeType = stage.rows[0]?.outcome_type ?? 'open';
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      'update crm.companies set current_stage_code = $3, updated_at = now() where id = $1 and workspace_id = $2',
      [companyId, user.uid, stageCode],
    );
    await client.query(
      `update crm.opportunities
          set stage_code = $3, stage_id = $4, status = $5,
              probability = coalesce($6::integer, probability), updated_at = now()
        where company_id = $1 and workspace_id = $2
          -- A won deal is sales history: excluding the company later must not turn it into a loss.
          and status is distinct from 'won'`,
      [companyId, user.uid, stageCode, stage.rows[0].id, outcomeType === 'won' ? 'won' : outcomeType === 'lost' ? 'lost' : outcomeType === 'deferred' ? 'deferred' : 'open', stageProbability(stageCode)],
    );
    await client.query('commit');
  } catch (err) {
    await client.query('rollback');
    return { status: 500, body: { code: 'write_failed', error: err instanceof Error ? err.message : 'The move failed.' } };
  } finally {
    client.release();
  }
  return {
    status: 200,
    body: { companyId, stageCode, bucket: bucketOf(stageCode), movedAt: new Date().toISOString() },
  };
}
