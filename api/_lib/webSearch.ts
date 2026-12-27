/**
 * Searching the web for a study (BR-57).
 *
 * A study names a market and perhaps a place. This asks the web the questions every study opens
 * with, who competes, what they charge, how big the market is, what its owners complain about, and
 * keeps the answers as proposals: a title, a link, a short extract and the day. A person approves
 * one into the evidence library or drops it. Nothing found here is a source, a price or a competitor
 * before that.
 *
 * Only the names of the market and the place leave the workspace. What comes back is untrusted text:
 * it is stored and shown as text, and no page is opened. The provider is Tavily, called with the
 * deployment's own key (`TAVILY_API_KEY`), and a daily limit keeps the free plan's month from running
 * out.
 *
 * The proposals live in `crm.assistant_proposals` under a tool of their own. The assistant's desk
 * leaves that tool out: these are decided here, by this module's rules.
 */
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { parsePlace } from './scope.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

export const WEB_SOURCE_TOOL = 'add_evidence_source';

const ENDPOINT = 'https://api.tavily.com/search';
/** Eight basic searches are eight credits; four runs a day stay inside the free plan's 1,000 a month. */
const RUNS_PER_DAY = 4;
/** The same study is not searched twice in this time, so two open tabs spend one run. */
const REPEAT_AFTER_MINUTES = 10;
const TIMEOUT_MS = 12_000;
const ASKED = 5;
const KEPT = 3;
const MIN_SCORE = 0.3;
const MAX_DECISIONS = 50;

/** Tavily's names for the countries it can favour. For any other the place's name is enough. */
const COUNTRIES: Record<string, string> = {
  EG: 'egypt',
  SA: 'saudi arabia',
  AE: 'united arab emirates',
  KW: 'kuwait',
  QA: 'qatar',
  BH: 'bahrain',
  OM: 'oman',
  JO: 'jordan',
  MA: 'morocco',
  TN: 'tunisia',
};

const SIDES: Record<string, readonly [ar: string, en: string]> = {
  north: ['شمال', 'north'],
  east: ['شرق', 'east'],
  south: ['جنوب', 'south'],
  west: ['غرب', 'west'],
  center: ['وسط', 'central'],
};

export type SearchKind = 'competitors' | 'prices' | 'figures' | 'complaints' | 'news';

/** What each kind is filed as once approved, in the evidence library's own vocabulary. */
const SOURCE_TYPES: Record<SearchKind, string> = {
  competitors: 'competitor_page',
  prices: 'product_page',
  figures: 'sector_analysis',
  complaints: 'other',
  news: 'news',
};

interface Named {
  ar: string;
  en: string;
}

/** The searches of one run. Each is one credit, so adding one lowers the runs a month can hold. */
export function searchQueries(market: Named, place: Named): { kind: SearchKind; query: string }[] {
  const ar = `${market.ar} ${place.ar}`.trim();
  const en = `${market.en} ${place.en}`.trim();
  return [
    { kind: 'competitors', query: `شركات تصميم مواقع وأنظمة ${ar}` },
    { kind: 'competitors', query: `website and software companies serving ${en}` },
    { kind: 'prices', query: `أسعار باقات تصميم موقع ونظام ${ar}` },
    { kind: 'prices', query: `website and software package prices ${en}` },
    { kind: 'figures', query: `إحصائيات عدد ${ar} تقرير رسمي` },
    { kind: 'figures', query: `${en} market size statistics report` },
    { kind: 'complaints', query: `مشاكل وشكاوى أصحاب ${ar}` },
    { kind: 'news', query: `أخبار قطاع ${ar}` },
  ];
}

export interface WebResult {
  kind: SearchKind;
  url: string;
  title: string;
  extract: string;
  publisher: string;
  publishedAt: string | null;
}

/** An address without its fragment and its campaign tags, or null when it is not a web page. */
export function pageAddress(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2000) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_|^(?:fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return null;
  }
}

const oneLine = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** The results worth a person's time: a web address, relevant enough, each page once. */
export function readResults(kind: SearchKind, body: unknown): WebResult[] {
  const rows = (body as { results?: unknown } | null)?.results;
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  const kept: WebResult[] = [];
  for (const row of rows as Record<string, unknown>[]) {
    const url = pageAddress(row?.url);
    if (!url || seen.has(url) || !(Number(row.score) >= MIN_SCORE)) continue;
    seen.add(url);
    const published = typeof row.published_date === 'string' ? new Date(row.published_date) : null;
    kept.push({
      kind,
      url,
      title: oneLine(row.title, 300) || url,
      extract: oneLine(row.content, 500),
      publisher: new URL(url).hostname.replace(/^www\./, ''),
      publishedAt: published && !Number.isNaN(published.getTime()) ? published.toISOString().slice(0, 10) : null,
    });
  }
  return kept;
}

type SearchFailure = 'search_key_refused' | 'search_quota' | 'search_unavailable';

async function searchOnce(
  fetcher: typeof fetch,
  key: string,
  query: string,
  country: string | undefined,
): Promise<{ body: unknown } | { failure: SearchFailure }> {
  try {
    const response = await fetcher(ENDPOINT, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query, search_depth: 'basic', max_results: ASKED, include_published_date: true, ...(country && { country }) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return { body: await response.json() };
    if (response.status === 401 || response.status === 403) return { failure: 'search_key_refused' };
    if (response.status === 432 || response.status === 433) return { failure: 'search_quota' };
    return { failure: 'search_unavailable' };
  } catch {
    return { failure: 'search_unavailable' };
  }
}

const FAILURES: Record<SearchFailure, { status: number; error: string }> = {
  search_key_refused: { status: 502, error: 'The search service refused the key.' },
  search_quota: { status: 502, error: 'The search plan is used up for this month.' },
  search_unavailable: { status: 502, error: 'The search service did not answer.' },
};

const text = (value: unknown): string => (typeof value === 'string' && value.length <= 200 ? value.trim() : '');
const refusal = (status: number, code: string, error: string): DbApiResult => ({ status, body: { code, error } });

function apiKey(): string {
  return (process.env.TAVILY_API_KEY ?? '').trim();
}

interface StudyScope {
  market: string;
  place: string;
  /** How a run of this choice is found again in the audit log. */
  key: string;
}

function readScope(body: unknown): StudyScope {
  const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const market = text(payload.market);
  const place = text(payload.place);
  return { market, place, key: `${market}|${place}` };
}

/** The market and the place in words, or the refusal when one of them is not this workspace's. */
async function nameScope(
  user: AuthUser,
  scope: StudyScope,
): Promise<{ market: Named; place: Named; country: string | undefined } | DbApiResult> {
  const pool = getDbPool();
  const market = (
    await pool.query<Named>('select name_ar as ar, name_en as en from crm.sectors where workspace_id = $1 and id = $2', [
      user.uid,
      scope.market,
    ])
  ).rows[0];
  if (!market) return refusal(400, 'bad_market', 'Unknown market.');
  if (!scope.place) return { market, place: { ar: '', en: '' }, country: undefined };

  const { id, direction } = parsePlace(scope.place);
  const place = (
    await pool.query<Named & { code: string }>(
      `select c.name_ar as ar, c.name_en as en, c.code from crm.countries c where c.workspace_id = $1 and c.id = $2
       union all
       select concat_ws(' ', r.name_ar, c.name_ar), concat_ws(' ', r.name_en, c.name_en), c.code
         from crm.regions r join crm.countries c on c.workspace_id = r.workspace_id and c.id = r.country_id
        where r.workspace_id = $1 and r.id = $2 and not $3::boolean`,
      [user.uid, id, direction !== null],
    )
  ).rows[0];
  if (!place) return refusal(400, 'bad_place', 'Unknown place.');
  const side = direction ? SIDES[direction] : undefined;
  return {
    market,
    place: { ar: [side?.[0], place.ar].filter(Boolean).join(' '), en: [side?.[1], place.en].filter(Boolean).join(' ') },
    country: COUNTRIES[place.code.toUpperCase()],
  };
}

/** Runs of the last day that spent credits: a run whose every search failed is taken back. */
const RUNS = `
  from crm.audit_logs run
 where run.workspace_id = $1 and run.entity = 'web_search' and run.action = 'web_search_run'
   and not exists (select 1 from crm.audit_logs f
                    where f.workspace_id = $1 and f.entity = 'web_search' and f.id = run.id || '-failed')`;

async function audit(
  client: Pick<PoolClient, 'query'>,
  user: AuthUser,
  entry: { id: string; action: string; entity: string; entityId: string; values: Record<string, unknown> },
): Promise<void> {
  await client.query(
    `insert into crm.audit_logs
       (id, workspace_id, actor_type, actor_label, action, entity, entity_id, previous_values, new_values, changed_fields)
     values ($1, $2, 'user', $3, $4, $5, $6, null, $7::jsonb, $8)`,
    [entry.id, user.uid, user.email ?? user.uid, entry.action, entry.entity, entry.entityId, JSON.stringify(entry.values), Object.keys(entry.values)],
  );
}

/** One transaction that holds this workspace's search lock, so counting and storing cannot race. */
async function locked<T>(user: AuthUser, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    await client.query("select pg_advisory_xact_lock(hashtextextended('web-search:' || $1, 0))", [user.uid]);
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Search the web for one market and place, and keep what is new as proposals. */
export async function webSearchRun(user: AuthUser, body: unknown, fetcher: typeof fetch = fetch): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const scope = readScope(body);
  if (!scope.market) return refusal(400, 'bad_market', 'Choose a market to search for.');
  const key = apiKey();
  if (!key) return refusal(409, 'search_not_configured', 'Web search has no key yet.');
  const named = await nameScope(user, scope);
  if ('status' in named) return named;

  const queries = searchQueries(named.market, named.place);
  const runId = randomUUID();
  const refused = await locked(user, async (client) => {
    const { rows } = await client.query<{ today: number; repeated: boolean | null }>(
      `select count(*)::int as today,
              bool_or(run.entity_id = $2 and run.created_at > now() - interval '${REPEAT_AFTER_MINUTES} minutes') as repeated
         ${RUNS} and run.created_at > now() - interval '1 day'`,
      [user.uid, scope.key],
    );
    if (rows[0].repeated) return refusal(409, 'search_just_ran', 'This market and place were searched a moment ago.');
    if (rows[0].today >= RUNS_PER_DAY) return refusal(429, 'search_daily_limit', 'The searches of the day are used up.');
    await audit(client, user, {
      id: runId, action: 'web_search_run', entity: 'web_search', entityId: scope.key, values: { searches: queries.length },
    });
    return null;
  });
  if (refused) return refused;

  const answers = await Promise.all(
    queries.map(async ({ kind, query }) => ({ kind, answer: await searchOnce(fetcher, key, query, named.country) })),
  );
  const failures = answers.flatMap(({ answer }) => ('failure' in answer ? [answer.failure] : []));
  if (failures.length === answers.length) {
    // A refused key or a used-up plan says more than a timeout that happened beside it.
    const failure = failures.find((code) => code !== 'search_unavailable') ?? 'search_unavailable';
    await audit(getDbPool(), user, {
      id: `${runId}-failed`, action: 'web_search_failed', entity: 'web_search', entityId: scope.key, values: { failure },
    });
    return refusal(FAILURES[failure].status, failure, FAILURES[failure].error);
  }

  const found = answers.flatMap(({ kind, answer }) => ('body' in answer ? readResults(kind, answer.body) : []));
  const added = await locked(user, async (client) => {
    // A page already in the library, or already shown for this choice whatever was decided, is not news.
    const { rows } = await client.query<{ url: string }>(
      `select url from crm.evidence_sources where workspace_id = $1 and url = any($2::text[])
       union
       select payload->>'url' from crm.assistant_proposals
        where workspace_id = $1 and tool = $3 and payload->>'market' = $4 and payload->>'place' = $5`,
      [user.uid, found.map(({ url }) => url), WEB_SOURCE_TOOL, scope.market, scope.place],
    );
    const known = new Set(rows.map(({ url }) => url));
    const perKind = new Map<SearchKind, number>();
    const fresh = found.filter(({ kind, url }) => {
      const held = perKind.get(kind) ?? 0;
      if (known.has(url) || held >= KEPT * queries.filter((query) => query.kind === kind).length) return false;
      known.add(url);
      perKind.set(kind, held + 1);
      return true;
    });
    if (fresh.length) {
      await client.query(
        `insert into crm.assistant_proposals (id, workspace_id, message_id, tool, summary, payload, status)
         select row.id, $1, $2, $3, row.payload->>'title', row.payload, 'proposed'
           from unnest($4::text[], $5::jsonb[]) as row(id, payload)`,
        [
          user.uid,
          `web-search:${runId}`,
          WEB_SOURCE_TOOL,
          fresh.map(() => randomUUID()),
          fresh.map((result) => JSON.stringify({ ...result, market: scope.market, place: scope.place })),
        ],
      );
    }
    return fresh.length;
  });
  return { status: 200, body: { added, failedSearches: failures.length } };
}

/** What waits for a decision on one market and place, and whether another search can run. */
export async function webSearchResults(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const scope = readScope(body);
  const pool = getDbPool();
  const [waiting, runs] = await Promise.all([
    pool.query<{ id: string; payload: WebResult; created_at: Date }>(
      `select id, payload, created_at from crm.assistant_proposals
        where workspace_id = $1 and tool = $2 and status = 'proposed'
          and payload->>'market' = $3 and payload->>'place' = $4
        order by created_at desc, id limit 200`,
      [user.uid, WEB_SOURCE_TOOL, scope.market, scope.place],
    ),
    pool.query<{ today: number; last_at: Date | null }>(
      `select count(*) filter (where run.created_at > now() - interval '1 day')::int as today,
              max(run.created_at) filter (where run.entity_id = $2) as last_at
         ${RUNS}`,
      [user.uid, scope.key],
    ),
  ]);
  return {
    status: 200,
    body: {
      configured: Boolean(apiKey()),
      runsLeft: Math.max(RUNS_PER_DAY - runs.rows[0].today, 0),
      lastRunAt: runs.rows[0].last_at?.toISOString() ?? null,
      results: waiting.rows.map(({ id, payload, created_at }) => ({
        id,
        kind: payload.kind,
        url: payload.url,
        title: payload.title,
        extract: payload.extract,
        publisher: payload.publisher,
        publishedAt: payload.publishedAt,
        foundAt: created_at.toISOString(),
      })),
    },
  };
}

/**
 * Keep results in the evidence library, or drop them.
 *
 * All of the named results move or none does: one that was decided elsewhere refuses the whole
 * request, so a screen that is behind is read again instead of half applied. A page the library
 * already holds keeps its record as it is.
 */
export async function webSearchDecide(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = (body && typeof body === 'object' ? body : {}) as { ids?: unknown; decision?: unknown };
  const ids = Array.isArray(payload.ids) ? [...new Set(payload.ids.map(text).filter(Boolean))] : [];
  if (!ids.length || ids.length > MAX_DECISIONS) return refusal(400, 'no_results', `Name 1 to ${MAX_DECISIONS} results.`);
  const { decision } = payload;
  if (decision !== 'keep' && decision !== 'drop') return refusal(400, 'invalid_decision', 'The decision is keep or drop.');

  return locked(user, async (client) => {
    const { rows } = await client.query<{ id: string; payload: WebResult; created_at: Date }>(
      `select id, payload, created_at from crm.assistant_proposals
        where workspace_id = $1 and tool = $2 and status = 'proposed' and id = any($3::text[])
        for update`,
      [user.uid, WEB_SOURCE_TOOL, ids],
    );
    if (rows.length !== ids.length) return refusal(409, 'already_decided', 'Some of these results were decided already.');
    for (const { id, payload: result, created_at } of rows) {
      let sourceId: string | null = null;
      if (decision === 'keep') {
        const saved = await client.query<{ id: string }>(
          `insert into crm.evidence_sources (id, workspace_id, url, title, source_type, publisher, notes, fetched_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8)
           on conflict (workspace_id, url) do nothing returning id`,
          [randomUUID(), user.uid, result.url, result.title, SOURCE_TYPES[result.kind], result.publisher, result.extract || null, created_at],
        );
        sourceId =
          saved.rows[0]?.id ??
          (await client.query<{ id: string }>('select id from crm.evidence_sources where workspace_id = $1 and url = $2', [user.uid, result.url]))
            .rows[0].id;
      }
      await client.query(
        `update crm.assistant_proposals
            set status = $3, decided_at = now(), applied_at = case when $3 = 'applied' then now() end, result = $4::jsonb
          where workspace_id = $1 and id = $2`,
        [user.uid, id, sourceId ? 'applied' : 'rejected', sourceId && JSON.stringify({ sourceId })],
      );
      await audit(client, user, {
        id: randomUUID(),
        action: sourceId ? 'web_result_kept' : 'web_result_dropped',
        entity: sourceId ? 'evidence_sources' : 'assistant_proposals',
        entityId: sourceId ?? id,
        values: { url: result.url, title: result.title },
      });
    }
    return { status: 200, body: { decided: rows.length } };
  });
}
