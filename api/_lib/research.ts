/**
 * Research projects: what is being asked, what was found, how each hypothesis fared, and what was
 * concluded. Migration 0053 creates the five tables this module writes.
 *
 * A project organises evidence and never owns it: a finding cites `crm.evidence_sources`, which stays
 * the one place a url and its publisher are kept. Three rules hold on the server, because no
 * constraint can say them:
 *
 *   * a finding is `verified` only when it cites at least one source of this workspace;
 *   * a hypothesis moves only by a recorded validation, never by editing its state;
 *   * a concluded or archived project is read-only until it is reopened.
 *
 * Every statement is scoped by the authenticated workspace (`user.uid`), which the API derives from
 * the verified token and never from the request body.
 */
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { NEWEST_PRICE } from './pageRereads.js';
import { CONTACTED } from './prospects.js';
import { competitorScopeClauses, parsePlace, projectScopeClauses, scopeClauses } from './scope.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

export const RESEARCH_STATUSES = ['draft', 'active', 'concluded', 'archived'] as const;
const SCOPES = ['internal', 'client'] as const;
const CERTAINTIES = ['verified', 'estimate', 'assumption'] as const;
const OUTCOMES = ['supported', 'refuted', 'inconclusive'] as const;

/** The states a reader may set by hand, first one the default. A hypothesis has none beyond its first. */
const ITEM_STATES: Record<string, readonly string[]> = {
  objective: ['open', 'met', 'dropped'],
  question: ['open', 'answered', 'dropped'],
  hypothesis: ['untested'],
  conclusion: ['stated'],
};

/** Each move, where it may start, and where it lands. */
const TRANSITIONS: Record<string, { from: readonly string[]; to: (typeof RESEARCH_STATUSES)[number] }> = {
  start: { from: ['draft'], to: 'active' },
  conclude: { from: ['active'], to: 'concluded' },
  reopen: { from: ['concluded'], to: 'active' },
  archive: { from: ['draft', 'active', 'concluded'], to: 'archived' },
  restore: { from: ['archived'], to: 'draft' },
};

const MAX_SOURCES_PER_FINDING = 20;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function fail(status: number, error: string, code: string): DbApiResult {
  return { status, body: { error, code } };
}

/** A calendar day as `YYYY-MM-DD`, null when empty, undefined when it is not a real day. */
export function calendarDay(value: unknown): string | null | undefined {
  if (value === null || value === undefined || value === '') return null;
  const raw = text(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const parsed = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === raw ? raw : undefined;
}

/** A refusal raised inside a transaction, so the one place that rolls back also answers. */
class Refusal extends Error {
  constructor(readonly result: DbApiResult) {
    super('refused');
  }
}

function refuse(status: number, error: string, code: string): never {
  throw new Refusal(fail(status, error, code));
}

async function transaction(user: AuthUser, work: (client: PoolClient) => Promise<unknown>): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const body = await work(client);
    await client.query('commit');
    return { status: 200, body };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if (error instanceof Refusal) return error.result;
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Lock a project for a write to it or to anything under it. Two people concluding a project and
 * adding a finding at once are put in order by this lock, so nothing lands in a closed project.
 */
async function lockProject(client: PoolClient, user: AuthUser, projectId: string): Promise<string> {
  const found = await client.query<{ status: string }>(
    'select status from crm.research_projects where workspace_id = $1 and id = $2 for update',
    [user.uid, projectId],
  );
  const status = found.rows[0]?.status;
  if (!status) refuse(404, 'No such research project.', 'not_found');
  return status;
}

async function lockOpenProject(client: PoolClient, user: AuthUser, body: Record<string, unknown>): Promise<string> {
  const projectId = text(body.projectId);
  if (!projectId) refuse(400, 'Which research project?', 'no_project');
  const status = await lockProject(client, user, projectId);
  if (status !== 'draft' && status !== 'active') {
    refuse(409, 'This research project is closed. Reopen it to change it.', 'project_closed');
  }
  await client.query('update crm.research_projects set updated_at = now() where workspace_id = $1 and id = $2', [
    user.uid,
    projectId,
  ]);
  return projectId;
}

async function audit(
  client: PoolClient,
  user: AuthUser,
  projectId: string,
  action: string,
  previous: Record<string, unknown> | null,
  next: Record<string, unknown> | null,
): Promise<void> {
  await client.query(
    `insert into crm.audit_logs
       (id, workspace_id, actor_type, actor_label, action, entity, entity_id, previous_values, new_values, changed_fields)
     values ($1, $2, 'user', $3, $4, 'research_project', $5, $6::jsonb, $7::jsonb, $8)`,
    [
      randomUUID(),
      user.uid,
      user.email ?? user.uid,
      action,
      projectId,
      previous && JSON.stringify(previous),
      next && JSON.stringify(next),
      Object.keys(next ?? previous ?? {}),
    ],
  );
}

const PROJECT_SELECT = `
  select p.id, p.title, p.summary, p.scope, p.status,
         p.company_id as "companyId", coalesce(nullif(c.name_ar, ''), c.name_en) as "companyName",
         p.idea_id as "ideaId", i.title as "ideaTitle",
         p.sector_id as market, sector.name_ar as "marketAr", sector.name_en as "marketEn",
         coalesce(p.region_id, p.country_id || coalesce(':' || p.direction, '')) as place, p.direction,
         coalesce(region.name_ar, country.name_ar) as "placeAr", coalesce(region.name_en, country.name_en) as "placeEn",
         to_char(p.starts_on, 'YYYY-MM-DD') as "startsOn", to_char(p.due_on, 'YYYY-MM-DD') as "dueOn",
         p.concluded_at as "concludedAt", p.created_at as "createdAt", p.updated_at as "updatedAt",
         (select count(*)::int from crm.research_items q
           where q.workspace_id = p.workspace_id and q.project_id = p.id and q.kind = 'question') as "questionCount",
         (select count(*)::int from crm.research_items q
           where q.workspace_id = p.workspace_id and q.project_id = p.id and q.kind = 'question'
             and q.state = 'open') as "openQuestionCount",
         (select count(*)::int from crm.research_findings f
           where f.workspace_id = p.workspace_id and f.project_id = p.id) as "findingCount"
    from crm.research_projects p
    left join crm.companies c on c.workspace_id = p.workspace_id and c.id = p.company_id
    left join crm.ideas i on i.workspace_id = p.workspace_id and i.id = p.idea_id
    left join crm.sectors sector on sector.workspace_id = p.workspace_id and sector.id = p.sector_id
    left join crm.countries country on country.workspace_id = p.workspace_id and country.id = p.country_id
    left join crm.regions region on region.workspace_id = p.workspace_id and region.id = p.region_id`;

export async function researchProjectsPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const status = text(payload.status);
  if (status && status !== 'all' && !(RESEARCH_STATUSES as readonly string[]).includes(status)) {
    return fail(400, 'Unsupported research status.', 'invalid_status');
  }
  const search = text(payload.search).slice(0, 160);
  const limit = Math.min(Math.max(Math.trunc(Number(payload.limit)) || 50, 1), 200);
  const params: unknown[] = [user.uid, status, search, limit + 1];
  const scoped = projectScopeClauses(payload, 'p', (value) => `$${params.push(value)}`);
  const ideaId = text(payload.ideaId);
  if (ideaId) scoped.push(`p.idea_id = $${params.push(ideaId)}`);
  const rows = await getDbPool().query(
    `${PROJECT_SELECT}
      where ${['p.workspace_id = $1', ...scoped].join(' and ')}
        -- An archived project is out of the way until it is asked for by name.
        and (p.status = $2 or $2 = 'all' or ($2 = '' and p.status <> 'archived'))
        and ($3 = '' or strpos(lower(p.title), lower($3)) > 0)
      order by p.updated_at desc, p.id desc
      limit $4`,
    params,
  );
  return { status: 200, body: { projects: rows.rows.slice(0, limit), hasMore: rows.rows.length > limit } };
}

export async function researchProjectGet(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = text(asRecord(body).id);
  if (!id) return fail(400, 'Which research project?', 'no_project');
  const pool = getDbPool();
  const scope = [user.uid, id];
  const [project, items, findings, validations] = await Promise.all([
    pool.query(`${PROJECT_SELECT} where p.workspace_id = $1 and p.id = $2`, scope),
    pool.query(
      `select id, kind, body, state, note, position from crm.research_items
        where workspace_id = $1 and project_id = $2 order by position, created_at, id`,
      scope,
    ),
    pool.query(
      `select f.id, f.question_id as "questionId", f.body, f.certainty, f.created_at as "createdAt",
              coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'title', coalesce(nullif(s.title, ''), s.url),
                                                            'url', s.url, 'publisher', s.publisher)
                                         order by l.created_at, s.id)
                          from crm.research_finding_sources l
                          join crm.evidence_sources s on s.workspace_id = l.workspace_id and s.id = l.source_id
                         where l.workspace_id = f.workspace_id and l.finding_id = f.id), '[]'::jsonb) as sources
         from crm.research_findings f
        where f.workspace_id = $1 and f.project_id = $2 order by f.created_at, f.id`,
      scope,
    ),
    pool.query(
      `select id, hypothesis_id as "hypothesisId", finding_id as "findingId", outcome, note,
              created_by_label as "createdBy", created_at as "createdAt"
         from crm.research_validations
        where workspace_id = $1 and project_id = $2 order by created_at desc, id desc`,
      scope,
    ),
  ]);
  if (!project.rows[0]) return fail(404, 'No such research project.', 'not_found');
  return {
    status: 200,
    body: { project: project.rows[0], items: items.rows, findings: findings.rows, validations: validations.rows },
  };
}

/** A price or a source read longer ago than this is read again before it is used in a sales conversation. */
const STALE_DAYS = 90;

/**
 * What the workspace holds today about one market and place: the clients, the competitors, and how
 * fresh what is known about them is. It is counted when it is asked for, so it is never out of date.
 *
 * Without a market and a place it is the whole workspace. A competitor carries no market, so the
 * competitors are those of the place alone.
 */
export async function researchBrief(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const scope = asRecord(body);
  const read = async (statement: (clause: (alias: string) => string) => string, build: typeof scopeClauses) => {
    const params: unknown[] = [user.uid];
    const clause = (alias: string) =>
      build(scope, alias, (value) => `$${params.push(value)}`).map((part) => ` and ${part}`).join('');
    const sql = statement(clause);
    return (await getDbPool().query<Record<string, unknown>>(sql, params)).rows[0] ?? {};
  };
  const [clients, competitors, sources] = await Promise.all([
    read(
      (clause) => `
        with held as (
          select c.website_status in ('none', 'ota_only', 'outdated') as needy,
                 c.website_status = 'unknown' as unchecked,
                 btrim(coalesce(c.phone_e164, c.phone, '')) <> '' as phoned,
                 ${CONTACTED} as contacted
            from crm.companies c
           where c.workspace_id = $1 and c.is_deleted = false and c.is_demo = false${clause('c')})
        select count(*)::int as total,
               count(*) filter (where needy)::int as "needSite",
               count(*) filter (where unchecked)::int as "siteUnknown",
               count(*) filter (where not phoned)::int as "noPhone",
               count(*) filter (where contacted)::int as contacted
          from held`,
      scopeClauses,
    ),
    read(
      (clause) => `
        select count(*)::int as total,
               count(*) filter (where price.seen is null)::int as "noPrice",
               count(*) filter (where price.seen < now() - interval '${STALE_DAYS} days')::int as "stalePrice",
               count(*) filter (where price.changed)::int as "changedPrice",
               max(price.seen) as "lastPriceAt"
          from crm.competitors t
          left join lateral (
            select max(p.observed_at) as seen,
                   bool_or(p.page_changed_at is not null and ${NEWEST_PRICE}) as changed
              from crm.competitor_pricing_observations p
             where p.workspace_id = t.workspace_id and p.competitor_id = t.id) price on true
         where t.workspace_id = $1 and t.is_deleted = false${clause('t')}`,
      competitorScopeClauses,
    ),
    read(
      (clause) => `
        select count(*)::int as total,
               count(*) filter (where cited.fetched_at is null or cited.fetched_at < now() - interval '${STALE_DAYS} days')::int as stale,
               count(*) filter (where cited.page_changed_at is not null)::int as changed
          from (select distinct s.id, s.fetched_at, s.page_changed_at
                  from crm.research_projects p
                  join crm.research_findings f on f.workspace_id = p.workspace_id and f.project_id = p.id
                  join crm.research_finding_sources l on l.workspace_id = f.workspace_id and l.finding_id = f.id
                  join crm.evidence_sources s on s.workspace_id = l.workspace_id and s.id = l.source_id
                 where p.workspace_id = $1 and p.status <> 'archived'${clause('p')}) cited`,
      projectScopeClauses,
    ),
  ]);
  return { status: 200, body: { clients, competitors, sources, staleDays: STALE_DAYS } };
}

/** The columns a project update may name, and the payload key each one comes from. */
const PROJECT_UPDATE_COLUMNS: ReadonlyArray<readonly [key: string, column: string]> = [
  ['title', 'title'],
  ['summary', 'summary'],
  ['scope', 'scope'],
  ['companyId', 'company_id'],
  ['ideaId', 'idea_id'],
  ['startsOn', 'starts_on'],
  ['dueOn', 'due_on'],
  ['market', 'sector_id'],
  ['place', 'country_id'],
];

/** The market a project studies: any row of this workspace's market tree, or none. */
async function readMarket(client: PoolClient, user: AuthUser, value: unknown): Promise<string | null> {
  const market = text(value);
  if (!market) return null;
  const found = await client.query('select 1 from crm.sectors where workspace_id = $1 and id = $2', [user.uid, market]);
  if (!found.rowCount) refuse(400, 'Unknown market.', 'bad_market');
  return market;
}

/** The place a project studies, as the columns that hold it: country, direction, region. */
async function readPlace(
  client: PoolClient,
  user: AuthUser,
  value: unknown,
): Promise<[country: string | null, direction: string | null, region: string | null]> {
  const raw = text(value);
  if (!raw) return [null, null, null];
  const { id, direction } = parsePlace(raw);
  const found = await client.query<{ country_id: string; region_id: string | null }>(
    `select id as country_id, null::text as region_id from crm.countries where workspace_id = $1 and id = $2
     union all
     select country_id, id from crm.regions where workspace_id = $1 and id = $2 and not $3::boolean`,
    [user.uid, id, direction !== null],
  );
  const place = found.rows[0];
  if (!place) refuse(400, 'Unknown place.', 'bad_place');
  return [place.country_id, direction, place.region_id];
}

/** The questions a new study opens with, in the reader's own language. */
function readQuestions(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 20) refuse(400, 'Up to 20 opening questions.', 'invalid_questions');
  const questions = value.map(text).filter(Boolean);
  if (questions.some((question) => question.length > 1000)) refuse(400, 'A question is too long.', 'too_long');
  return questions;
}

export async function researchProjectSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  return transaction(user, async (client) => {
    const id = text(payload.id);
    const named = (key: string): boolean => Object.prototype.hasOwnProperty.call(payload, key);
    if (id) return await updateProject(client, user, id, payload, named);

    const title = text(payload.title);
    if (!title) refuse(400, 'A title is required.', 'title_required');
    const summary = text(payload.summary);
    if (title.length > 160 || summary.length > 4000) refuse(400, 'The title or the summary is too long.', 'too_long');
    const scope = text(payload.scope) || 'internal';
    if (!(SCOPES as readonly string[]).includes(scope)) refuse(400, 'Unsupported scope.', 'invalid_scope');
    const companyId = scope === 'client' ? text(payload.companyId) : '';
    // Client research with no client is internal research with a wrong label.
    if (scope === 'client' && !companyId) refuse(400, 'Client research names its company.', 'company_required');
    const startsOn = calendarDay(payload.startsOn);
    const dueOn = calendarDay(payload.dueOn);
    if (startsOn === undefined || dueOn === undefined) refuse(400, 'That is not a date.', 'invalid_date');
    if (startsOn && dueOn && dueOn < startsOn) refuse(400, 'The due date is before the start.', 'invalid_dates');
    const ideaId = text(payload.ideaId);

    if (companyId) {
      const company = await client.query(
        'select 1 from crm.companies where workspace_id = $1 and id = $2 and not is_deleted',
        [user.uid, companyId],
      );
      if (!company.rowCount) refuse(400, 'Unknown company.', 'bad_company');
    }
    if (ideaId) {
      const idea = await client.query('select 1 from crm.ideas where workspace_id = $1 and id = $2', [user.uid, ideaId]);
      if (!idea.rowCount) refuse(400, 'Unknown idea.', 'bad_idea');
    }

    const market = await readMarket(client, user, payload.market);
    const place = await readPlace(client, user, payload.place);
    const questions = readQuestions(payload.questions);

    const values = [title, summary, scope, companyId || null, ideaId || null, startsOn, dueOn, market, ...place];
    const created = randomUUID();
    await client.query(
      `insert into crm.research_projects
         (workspace_id, id, title, summary, scope, company_id, idea_id, starts_on, due_on,
          sector_id, country_id, direction, region_id, created_by_uid)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $1)`,
      [user.uid, created, ...values],
    );
    if (questions.length) {
      await client.query(
        `insert into crm.research_items (workspace_id, id, project_id, kind, body, state, position, created_by_uid)
         select $1, asked.id, $2, 'question', asked.body, 'open', asked.at - 1, $1
           from unnest($3::text[], $4::text[]) with ordinality as asked (id, body, at)`,
        [user.uid, created, questions.map(() => randomUUID()), questions],
      );
    }
    await audit(client, user, created, 'research_created', null, { title, scope, questions: questions.length });
    return { id: created };
  });
}

/**
 * Update the fields the request names, and nothing else.
 *
 * The update used to write every column from the payload with '' and null standing in for an absent
 * field, so `{ id, title }` cleared the summary, both dates, the idea and the company, and reset the
 * scope to internal. The rules are applied to the stored row for the same reason: a request that
 * does not mention the scope is not a request to leave client research, so the client-scope guard
 * now sees what is stored rather than a default it just wrote.
 *
 * The row and its audit entry go in one statement: a research log that cannot say an item was
 * rewritten or a finding was promoted is not a log.
 */
async function updateProject(
  client: PoolClient,
  user: AuthUser,
  id: string,
  payload: Record<string, unknown>,
  named: (key: string) => boolean,
): Promise<unknown> {
  await lockOpenProject(client, user, { projectId: id });
  const found = await client.query<{
    title: string; summary: string; scope: string; company_id: string | null;
    idea_id: string | null; starts_on: string | null; due_on: string | null;
  }>(
    `select title, summary, scope, company_id, idea_id,
            to_char(starts_on, 'YYYY-MM-DD') as starts_on, to_char(due_on, 'YYYY-MM-DD') as due_on
       from crm.research_projects where workspace_id = $1 and id = $2`,
    [user.uid, id],
  );
  const stored = found.rows[0];
  if (!stored) refuse(404, 'No such research project.', 'not_found');

  const assignments: string[] = [];
  const values: unknown[] = [user.uid, id];
  const changed: string[] = [];
  const set = (key: string, column: string, value: unknown): void => {
    values.push(value);
    assignments.push(`${column} = $${values.length}`);
    changed.push(key);
  };

  const title = named('title') ? text(payload.title) : stored.title;
  if (!title) refuse(400, 'A title is required.', 'title_required');
  const summary = named('summary') ? text(payload.summary) : stored.summary;
  if (title.length > 160 || summary.length > 4000) refuse(400, 'The title or the summary is too long.', 'too_long');
  const scope = named('scope') ? text(payload.scope) : stored.scope;
  if (!(SCOPES as readonly string[]).includes(scope)) refuse(400, 'Unsupported scope.', 'invalid_scope');
  const companyId = scope === 'client'
    ? (named('companyId') ? text(payload.companyId) : (stored.company_id ?? ''))
    : '';
  if (scope === 'client' && !companyId) refuse(400, 'Client research names its company.', 'company_required');
  if (companyId) {
    const company = await client.query(
      'select 1 from crm.companies where workspace_id = $1 and id = $2 and not is_deleted',
      [user.uid, companyId],
    );
    if (!company.rowCount) refuse(400, 'Unknown company.', 'bad_company');
  }
  const ideaId = named('ideaId') ? text(payload.ideaId) : (stored.idea_id ?? '');
  if (named('ideaId') && ideaId) {
    const idea = await client.query('select 1 from crm.ideas where workspace_id = $1 and id = $2', [user.uid, ideaId]);
    if (!idea.rowCount) refuse(400, 'Unknown idea.', 'bad_idea');
  }
  const startsOn = named('startsOn') ? calendarDay(payload.startsOn) : stored.starts_on;
  const dueOn = named('dueOn') ? calendarDay(payload.dueOn) : stored.due_on;
  if (startsOn === undefined || dueOn === undefined) refuse(400, 'That is not a date.', 'invalid_date');
  if (startsOn && dueOn && dueOn < startsOn) refuse(400, 'The due date is before the start.', 'invalid_dates');

  if (named('title')) set('title', 'title', title);
  if (named('summary')) set('summary', 'summary', summary);
  if (named('scope')) set('scope', 'scope', scope);
  // A project that is not client research carries no company, which is the rule the create path
  // applies; naming either field is what re-states the pair.
  if (named('scope') || named('companyId')) set('companyId', 'company_id', companyId || null);
  if (named('ideaId')) set('ideaId', 'idea_id', ideaId || null);
  if (named('startsOn')) set('startsOn', 'starts_on', startsOn);
  if (named('dueOn')) set('dueOn', 'due_on', dueOn);
  if (named('market')) set('market', 'sector_id', await readMarket(client, user, payload.market));
  if (named('place')) {
    const [country, direction, region] = await readPlace(client, user, payload.place);
    set('place', 'country_id', country);
    values.push(direction, region);
    assignments.push(`direction = $${values.length - 1}`, `region_id = $${values.length}`);
  }
  if (!assignments.length) {
    refuse(400, `No project fields were supplied. Name any of ${PROJECT_UPDATE_COLUMNS.map(([key]) => key).join(', ')}.`, 'no_fields');
  }

  values.push(randomUUID(), user.email ?? user.uid, changed);
  const auditId = values.length - 2;
  const actor = values.length - 1;
  const fields = values.length;
  await client.query(
    `with previous as (
       select title, summary, scope, company_id, idea_id, starts_on, due_on,
              sector_id, country_id, direction, region_id
         from crm.research_projects where workspace_id = $1 and id = $2
     ), updated as (
       update crm.research_projects set ${assignments.join(', ')}, updated_at = now()
        where workspace_id = $1 and id = $2
        returning id, title, summary, scope, company_id, idea_id, starts_on, due_on,
                  sector_id, country_id, direction, region_id
     ), logged as (
       insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
          previous_values, new_values, changed_fields)
       select $${auditId}, $1, 'user', $${actor}, 'research_updated', 'research_project', updated.id,
              to_jsonb(previous), to_jsonb(updated), $${fields}::text[]
         from updated left join previous on true
       returning id
     )
     select id from updated`,
    values,
  );
  return { id };
}

export async function researchProjectTransition(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const name = text(payload.transition);
  const move = Object.hasOwn(TRANSITIONS, name) ? TRANSITIONS[name] : undefined;
  if (!move) return fail(400, 'Unsupported transition.', 'invalid_transition');
  return transaction(user, async (client) => {
    const id = text(payload.id);
    if (!id) refuse(400, 'Which research project?', 'no_project');
    const from = await lockProject(client, user, id);
    if (!move.from.includes(from)) refuse(409, `A ${from} project cannot ${name}.`, 'invalid_transition');
    const needed = { start: 'question', conclude: 'conclusion' }[name];
    if (needed) {
      const found = await client.query(
        'select 1 from crm.research_items where workspace_id = $1 and project_id = $2 and kind = $3 limit 1',
        [user.uid, id, needed],
      );
      if (!found.rowCount) refuse(409, `The project has no ${needed} yet.`, `${needed}_required`);
    }
    await client.query(
      `update crm.research_projects
          set status = $3,
              concluded_at = case when $3 = 'concluded' then now() when $3 = 'archived' then concluded_at end,
              updated_at = now()
        where workspace_id = $1 and id = $2`,
      [user.uid, id, move.to],
    );
    await audit(client, user, id, `research_${name}`, { status: from }, { status: move.to });
    return { id, status: move.to };
  });
}

export async function researchItemSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  return transaction(user, async (client) => {
    const projectId = await lockOpenProject(client, user, payload);
    const id = text(payload.id);
    const wording = text(payload.body);
    if (!wording) refuse(400, 'Write it before saving it.', 'body_required');
    const note = text(payload.note);
    if (wording.length > 1000 || note.length > 2000) refuse(400, 'That is too long.', 'too_long');

    let kind = text(payload.kind);
    let current = '';
    if (id) {
      const found = await client.query<{ kind: string; state: string }>(
        'select kind, state from crm.research_items where workspace_id = $1 and project_id = $2 and id = $3',
        [user.uid, projectId, id],
      );
      if (!found.rows[0]) refuse(404, 'No such item in this project.', 'not_found');
      ({ kind, state: current } = found.rows[0]);
    }
    const states = Object.hasOwn(ITEM_STATES, kind) ? ITEM_STATES[kind] : undefined;
    if (!states) refuse(400, 'Unsupported item kind.', 'invalid_kind');
    const state = text(payload.state) || current || states[0];
    if (state !== current && !states.includes(state as string)) refuse(400, 'Unsupported state.', 'invalid_state');
    // `untested` is a hypothesis's first state only: once tested, its history says otherwise.
    if (kind === 'hypothesis' && current && state !== current) {
      refuse(409, 'A hypothesis moves by a recorded validation.', 'validation_required');
    }

    if (id) {
      // The item and its audit row go in one statement: an item's wording can be rewritten, and a
      // research log that cannot say so is not a log.
      await client.query(
        `with previous as (
           select kind, body, state, note from crm.research_items
            where workspace_id = $1 and project_id = $2 and id = $3
         ), updated as (
           update crm.research_items set body = $4, state = $5, note = $6, updated_at = now()
            where workspace_id = $1 and project_id = $2 and id = $3
            returning id, kind, body, state, note
         ), logged as (
           insert into crm.audit_logs
             (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
              previous_values, new_values, changed_fields)
           select $7, $1, 'user', $8, 'research_item_updated', 'research_project', $2,
                  to_jsonb(previous), to_jsonb(updated), array['body', 'state', 'note']::text[]
             from updated left join previous on true
           returning id
         )
         select id from updated`,
        [user.uid, projectId, id, wording, state, note, randomUUID(), user.email ?? user.uid],
      );
      return { id };
    }
    const created = randomUUID();
    await client.query(
      `with inserted as (
         insert into crm.research_items (workspace_id, project_id, id, kind, body, state, note, position, created_by_uid)
         select $1, $2, $3, $4, $5, $6, $7, coalesce(max(position), -1) + 1, $1
           from crm.research_items where workspace_id = $1 and project_id = $2 and kind = $4
         returning id, kind, body, state, note
       ), logged as (
         insert into crm.audit_logs
           (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
            previous_values, new_values, changed_fields)
         select $8, $1, 'user', $9, 'research_item_added', 'research_project', $2,
                null, to_jsonb(inserted), array['body', 'state', 'note']::text[]
           from inserted
         returning id
       )
       select id from inserted`,
      [user.uid, projectId, created, kind, wording, state, note, randomUUID(), user.email ?? user.uid],
    );
    return { id: created };
  });
}

/** Remove an item or a finding. What it said is kept in the audit row, since the record itself goes. */
async function removeChild(
  user: AuthUser,
  body: unknown,
  table: 'research_items' | 'research_findings',
  action: string,
): Promise<DbApiResult> {
  const payload = asRecord(body);
  return transaction(user, async (client) => {
    const projectId = await lockOpenProject(client, user, payload);
    const id = text(payload.id);
    const removed = await client.query<{ body: string }>(
      `delete from crm.${table} where workspace_id = $1 and project_id = $2 and id = $3 returning body`,
      [user.uid, projectId, id],
    );
    if (!removed.rows[0]) refuse(404, 'No such record in this project.', 'not_found');
    await audit(client, user, projectId, action, { body: removed.rows[0].body }, null);
    return { id };
  });
}

export function researchItemDelete(user: AuthUser, body: unknown): Promise<DbApiResult> {
  return removeChild(user, body, 'research_items', 'research_item_removed');
}

export function researchFindingDelete(user: AuthUser, body: unknown): Promise<DbApiResult> {
  return removeChild(user, body, 'research_findings', 'research_finding_removed');
}

export async function researchFindingSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  return transaction(user, async (client) => {
    const projectId = await lockOpenProject(client, user, payload);
    const wording = text(payload.body);
    if (!wording) refuse(400, 'Write the finding before saving it.', 'body_required');
    if (wording.length > 2000) refuse(400, 'The finding is too long.', 'too_long');
    const certainty = text(payload.certainty) || 'assumption';
    if (!(CERTAINTIES as readonly string[]).includes(certainty)) refuse(400, 'Unsupported certainty.', 'invalid_certainty');
    if (payload.sourceIds !== undefined && !Array.isArray(payload.sourceIds)) {
      refuse(400, 'Sources are a list of ids.', 'bad_source');
    }
    const sourceIds = [...new Set(((payload.sourceIds as unknown[] | undefined) ?? []).map(text).filter(Boolean))];
    if (sourceIds.length > MAX_SOURCES_PER_FINDING) refuse(400, 'Too many sources on one finding.', 'too_many_sources');
    if (certainty === 'verified' && !sourceIds.length) {
      refuse(400, 'A verified finding cites at least one source.', 'source_required');
    }
    if (sourceIds.length) {
      const found = await client.query(
        'select id from crm.evidence_sources where workspace_id = $1 and id = any($2::text[]) for key share',
        [user.uid, sourceIds],
      );
      if (found.rowCount !== sourceIds.length) refuse(400, 'Unknown evidence source.', 'bad_source');
    }
    const questionId = text(payload.questionId);
    if (questionId) {
      const question = await client.query(
        `select 1 from crm.research_items
          where workspace_id = $1 and project_id = $2 and id = $3 and kind = 'question'`,
        [user.uid, projectId, questionId],
      );
      if (!question.rowCount) refuse(400, 'That question is not in this project.', 'bad_question');
    }

    const requested = text(payload.id);
    const id = requested || randomUUID();
    // A finding moving from assumption to verified is the one change a research log exists to keep,
    // so the row and its audit entry are written together.
    const saved = requested
      ? await client.query(
          `with previous as (
             select body, certainty, question_id from crm.research_findings
              where workspace_id = $1 and project_id = $2 and id = $3
           ), updated as (
             update crm.research_findings set body = $4, certainty = $5, question_id = $6, updated_at = now()
              where workspace_id = $1 and project_id = $2 and id = $3
              returning id, body, certainty, question_id
           ), logged as (
             insert into crm.audit_logs
               (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
                previous_values, new_values, changed_fields)
             select $7, $1, 'user', $8, 'research_finding_updated', 'research_project', $2,
                    to_jsonb(previous), to_jsonb(updated), array['body', 'certainty', 'question_id']::text[]
               from updated left join previous on true
             returning id
           )
           select id from updated`,
          [user.uid, projectId, id, wording, certainty, questionId || null, randomUUID(), user.email ?? user.uid],
        )
      : await client.query(
          `with inserted as (
             insert into crm.research_findings (workspace_id, project_id, id, body, certainty, question_id, created_by_uid)
             values ($1, $2, $3, $4, $5, $6, $1)
             returning id, body, certainty, question_id
           ), logged as (
             insert into crm.audit_logs
               (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
                previous_values, new_values, changed_fields)
             select $7, $1, 'user', $8, 'research_finding_added', 'research_project', $2,
                    null, to_jsonb(inserted), array['body', 'certainty', 'question_id']::text[]
               from inserted
             returning id
           )
           select id from inserted`,
          [user.uid, projectId, id, wording, certainty, questionId || null, randomUUID(), user.email ?? user.uid],
        );
    if (!saved.rowCount) refuse(404, 'No such finding in this project.', 'not_found');
    await client.query(
      'delete from crm.research_finding_sources where workspace_id = $1 and finding_id = $2 and source_id <> all($3::text[])',
      [user.uid, id, sourceIds],
    );
    await client.query(
      `insert into crm.research_finding_sources (workspace_id, finding_id, source_id)
       select $1, $2, unnest($3::text[]) on conflict do nothing`,
      [user.uid, id, sourceIds],
    );
    return { id };
  });
}

/** Record one test of a hypothesis, and move the hypothesis to what it showed. */
export async function researchValidationSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  return transaction(user, async (client) => {
    const projectId = await lockOpenProject(client, user, payload);
    const outcome = text(payload.outcome);
    if (!(OUTCOMES as readonly string[]).includes(outcome)) refuse(400, 'Unsupported outcome.', 'invalid_outcome');
    const note = text(payload.note);
    if (!note) refuse(400, 'Say what the test showed.', 'note_required');
    if (note.length > 2000) refuse(400, 'The note is too long.', 'too_long');
    const hypothesisId = text(payload.hypothesisId);
    const hypothesis = await client.query<{ state: string }>(
      `select state from crm.research_items
        where workspace_id = $1 and project_id = $2 and id = $3 and kind = 'hypothesis'`,
      [user.uid, projectId, hypothesisId],
    );
    if (!hypothesis.rows[0]) refuse(404, 'That hypothesis is not in this project.', 'not_found');
    const findingId = text(payload.findingId);
    if (findingId) {
      const finding = await client.query(
        'select 1 from crm.research_findings where workspace_id = $1 and project_id = $2 and id = $3',
        [user.uid, projectId, findingId],
      );
      if (!finding.rowCount) refuse(400, 'That finding is not in this project.', 'bad_finding');
    }
    const id = randomUUID();
    await client.query(
      `insert into crm.research_validations
         (id, workspace_id, project_id, hypothesis_id, finding_id, outcome, note, created_by_uid, created_by_label)
       values ($1, $2, $3, $4, $5, $6, $7, $2, $8)`,
      [id, user.uid, projectId, hypothesisId, findingId || null, outcome, note, user.email ?? user.uid],
    );
    await client.query(
      `update crm.research_items set state = $4, updated_at = now()
        where workspace_id = $1 and project_id = $2 and id = $3`,
      [user.uid, projectId, hypothesisId, outcome],
    );
    await audit(client, user, projectId, 'research_validated', { state: hypothesis.rows[0].state }, { state: outcome });
    return { id };
  });
}
