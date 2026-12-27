/**
 * Reading cited pages again (migration 0060).
 *
 * A price and a source are read once, by a person, and then grow old without anyone noticing. This
 * opens their pages again about once a day and compares the figures they show, amounts of money and
 * percentages, with the figures they showed when a person last looked. A difference marks the record.
 *
 * It never changes a price and never stores the page: whether a new figure matters is a person's
 * decision, and `page-change-review` is where they say they have looked.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { fetchPage, newSession, type FetchSession, type PageResult } from './webTools.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

/** A page is due again this long after its last read, a little under a day so a daily run meets it. */
const REREAD_AFTER_HOURS = 20;
/** The most pages one run opens, and the time after which it opens no further one. */
const RUN_PAGES = 40;
const RUN_MS = 60_000;
/** More distinct figures than this is a catalogue, and the first ones in order are enough to compare. */
const MAX_FIGURES = 200;

const CURRENCIES: ReadonlyArray<readonly [code: string, written: string]> = [
  ['EGP', 'EGP|E£|LE|L\\.E\\.?|جنيه(?:ا|اً)?(?: مصر[يى])?|ج\\. ?م\\.?'],
  ['SAR', 'SAR|SR|ر\\.? ?س\\.?|ريال(?: سعودي)?|﷼'],
  ['AED', 'AED|درهم'],
  ['USD', 'USD|US\\$|\\$|دولار'],
  ['EUR', 'EUR|€|يورو'],
  ['GBP', 'GBP|£'],
];
const NUMBER = '\\d+(?:,\\d{3})*(?:\\.\\d+)?';
const NOT_IN_A_WORD = { before: '(?<![\\p{L}\\d.,])', after: '(?![\\p{L}\\d])' };
const AMOUNTS = CURRENCIES.map(([code, written]) => ({
  code,
  before: new RegExp(`${NOT_IN_A_WORD.before}(?:${written})\\s{0,2}(${NUMBER})(?!\\d)`, 'giu'),
  after: new RegExp(`(?<![\\d.,])(${NUMBER})\\s{0,2}(?:${written})${NOT_IN_A_WORD.after}`, 'giu'),
}));
const PERCENT = new RegExp(`(?<![\\d.,])(${NUMBER})\\s?%`, 'gu');

/** Arabic digits and separators written the Latin way, so one price reads the same in both. */
function latinNumbers(text: string): string {
  return text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/٬|(?<=\d)،(?=\d{3})/g, ',')
    .replace(/٫/g, '.')
    .replace(/٪/g, '%');
}

/** The amounts of money and the percentages a page shows: each once, in a fixed order. */
export function pageFigures(text: string): string[] {
  const source = latinNumbers(text);
  const found = new Set<string>();
  const add = (written: string | undefined, unit: string) => {
    const value = Number((written ?? '').replace(/,/g, ''));
    if (Number.isFinite(value)) found.add(unit === '%' ? `${value}%` : `${value} ${unit}`);
  };
  for (const { code, before, after } of AMOUNTS) {
    for (const match of source.matchAll(before)) add(match[1], code);
    for (const match of source.matchAll(after)) add(match[1], code);
  }
  for (const match of source.matchAll(PERCENT)) add(match[1], '%');
  return [...found].sort().slice(0, MAX_FIGURES);
}

/** Why a page could not be read, in the three answers a person can act on. */
export function pageError(result: Extract<PageResult, { ok: false }>): 'gone' | 'refused' | 'no_answer' {
  if (result.status === 404 || result.status === 410) return 'gone';
  return result.reason === 'robots' || result.reason === 'blocked' ? 'refused' : 'no_answer';
}

/** The two tables that cite a page, and the column each keeps its address in. */
const CITING = [
  { table: 'competitor_pricing_observations', url: 'source_url' },
  { table: 'evidence_sources', url: 'url' },
] as const;

/** Only the newest price of a package counts: an older one is history, and its page has moved on. */
export const NEWEST_PRICE = `not exists (
  select 1 from crm.competitor_pricing_observations newer
   where newer.workspace_id = p.workspace_id and newer.competitor_id = p.competitor_id
     and newer.source_url is not distinct from p.source_url
     and newer.package_name is not distinct from p.package_name
     and (newer.observed_at, newer.id) > (p.observed_at, p.id))`;

const NOT_DEMO = 'not exists (select 1 from crm.workspaces w where w.id = t.workspace_id and w.is_demo)';

/**
 * Read the pages that are due, the longest unread first.
 *
 * One address is opened once however many records cite it. A run stamps the page before it opens it,
 * so two runs at the same minute do not both read it and a page that fails waits for the next day
 * like any other. One failing page does not stop the rest.
 */
export async function rereadDuePages(
  session: FetchSession = newSession(),
  onlyWorkspace: string | null = null,
): Promise<{ read: number; changed: number; failed: number }> {
  const pool = getDbPool();
  const started = session.now();
  const at = new Date(started).toISOString();
  const dueBefore = new Date(started - REREAD_AFTER_HOURS * 3_600_000).toISOString();
  const due = await pool.query<{ url: string }>(
    `select cited.url
       from (select t.url, t.workspace_id, t.page_checked_at from crm.evidence_sources t
             union all
             select p.source_url, p.workspace_id, p.page_checked_at
               from crm.competitor_pricing_observations p
               join crm.competitors c on c.id = p.competitor_id and c.workspace_id = p.workspace_id
              where c.is_deleted = false and ${NEWEST_PRICE}) cited
       join crm.workspaces w on w.id = cited.workspace_id and w.is_demo = false
      where cited.url ~* '^https?://' and ($3::text is null or cited.workspace_id = $3)
        and (cited.page_checked_at is null or cited.page_checked_at <= $1::timestamptz)
      group by cited.url
      order by min(cited.page_checked_at) nulls first, cited.url
      limit $2`,
    [dueBefore, RUN_PAGES, onlyWorkspace],
  );

  const summary = { read: 0, changed: 0, failed: 0 };
  for (const { url } of due.rows) {
    if (session.now() - started > RUN_MS) break;
    try {
      let claimed = 0;
      for (const { table, url: column } of CITING) {
        const stamped = await pool.query(
          `update crm.${table} t set page_checked_at = $2
            where t.${column} = $1 and ${NOT_DEMO}
              and (t.page_checked_at is null or t.page_checked_at <= $3::timestamptz)`,
          [url, at, dueBefore],
        );
        claimed += stamped.rowCount ?? 0;
      }
      if (!claimed) continue;

      const page = await fetchPage(url, session);
      if (!page.ok) {
        for (const { table, url: column } of CITING) {
          await pool.query(`update crm.${table} t set page_error = $2 where t.${column} = $1 and ${NOT_DEMO}`, [url, pageError(page)]);
        }
        summary.failed += 1;
        continue;
      }
      const figures = pageFigures(page.text);
      let changed = false;
      for (const { table, url: column } of CITING) {
        // The first read only records what the page shows. After that a difference is dated once, and a
        // page that goes back to what a person accepted is no longer marked.
        const saved = await pool.query<{ changed: boolean }>(
          `update crm.${table} t
              set page_error = null,
                  page_figures = coalesce(t.page_figures, $2::text[]),
                  page_figures_now = $2::text[],
                  page_changed_at = case when t.page_figures is null or t.page_figures = $2::text[] then null
                                         else coalesce(t.page_changed_at, $3::timestamptz) end
            where t.${column} = $1 and ${NOT_DEMO}
            returning t.page_changed_at is not null as changed`,
          [url, figures, at],
        );
        changed ||= saved.rows.some((row) => row.changed);
      }
      summary.read += 1;
      if (changed) summary.changed += 1;
    } catch (error) {
      console.error('page re-read failed', error instanceof Error ? error.name : 'unknown');
      summary.failed += 1;
    }
  }
  return summary;
}

interface ChangedRow {
  url: string;
  kind: 'price' | 'source';
  competitor_id: string | null;
  name: string | null;
  figures: string[];
  figures_now: string[];
  changed_at: Date;
}

/** The pages waiting for a person: what each showed before, what it shows now, and what cites it. */
export async function pageChanges(user: AuthUser): Promise<DbApiResult> {
  const result = await getDbPool().query<ChangedRow>(
    `select p.source_url as url, 'price' as kind, p.competitor_id,
            concat_ws(' · ', c.display_name, p.package_name) as name,
            p.page_figures as figures, p.page_figures_now as figures_now, p.page_changed_at as changed_at
       from crm.competitor_pricing_observations p
       join crm.competitors c on c.id = p.competitor_id and c.workspace_id = p.workspace_id
      where p.workspace_id = $1 and p.page_changed_at is not null and c.is_deleted = false and ${NEWEST_PRICE}
     union all
     select s.url, 'source', null, s.title, s.page_figures, s.page_figures_now, s.page_changed_at
       from crm.evidence_sources s
      where s.workspace_id = $1 and s.page_changed_at is not null
      order by changed_at desc, url, kind, name
      limit 200`,
    [user.uid],
  );
  const pages = new Map<string, {
    url: string; changedAt: string; before: string[]; now: string[];
    records: { kind: 'price' | 'source'; name: string | null; competitorId: string | null }[];
  }>();
  for (const row of result.rows) {
    const page = pages.get(row.url) ?? {
      url: row.url,
      changedAt: row.changed_at.toISOString(),
      before: row.figures.filter((figure) => !row.figures_now.includes(figure)),
      now: row.figures_now.filter((figure) => !row.figures.includes(figure)),
      records: [],
    };
    page.records.push({ kind: row.kind, name: row.name, competitorId: row.competitor_id });
    pages.set(row.url, page);
  }
  return { status: 200, body: { pages: [...pages.values()] } };
}

/**
 * A person has looked at the page. What it shows now is what the next read is compared with, for
 * every record of this workspace that cites it, and a source counts as read on that day. No price is
 * changed: a new one is recorded as its own observation.
 */
export async function pageChangeReview(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const url = String((body as { url?: unknown } | null)?.url ?? '').trim();
  if (!url) return { status: 400, body: { error: 'Which page?', code: 'no_page' } };
  const reviewed = await getDbPool().query(
    `with prices as (
       update crm.competitor_pricing_observations
          set page_figures = page_figures_now, page_changed_at = null
        where workspace_id = $1 and source_url = $2 and page_changed_at is not null
        returning id
     ), sources as (
       update crm.evidence_sources
          set page_figures = page_figures_now, page_changed_at = null, fetched_at = page_checked_at, updated_at = now()
        where workspace_id = $1 and url = $2 and page_changed_at is not null
        returning id
     ), records as (
       select id, 'competitor_pricing_observations' as entity from prices
       union all select id, 'evidence_sources' from sources
     ), logged as (
       insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id, previous_values, new_values, changed_fields)
       select $3 || '-' || row_number() over (), $1, 'user', $4, 'page_change_reviewed', entity, id, null,
              jsonb_build_object('url', $2::text), array['page_figures']
         from records
       returning id
     )
     select id from records`,
    [user.uid, url, randomUUID(), user.email ?? user.uid],
  );
  if (!reviewed.rowCount) return { status: 404, body: { error: 'No change waits on this page.', code: 'not_found' } };
  return { status: 200, body: { reviewed: reviewed.rowCount } };
}
