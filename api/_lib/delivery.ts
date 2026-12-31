/**
 * Delivery & Success: the project, its milestones and its deliverables.
 *
 * docs/architecture/general-plan.md defines Application 06 as Post-Sale Delivery and Customer
 * Lifecycle. The user approved building it; migration 0041 creates the three tables this module
 * writes. SLA and health live on the project as fields - they describe one project at a time - and
 * Renewal and Expansion are not modelled yet, because they are commercial lifecycle events with
 * their own dates and owners and guessing their shape now would be worse than leaving them out.
 *
 * Every statement is scoped by the authenticated workspace (`user.uid`), which the API derives from
 * the verified Firebase token, never from the request body.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';
import { scopeClauses } from './scope.js';
import { deliveryExpansions } from './deliveryExpansion.js';
import { projectCostLedger, recordProjectCost } from './projectProfitability.js';

export const PROJECT_STATUSES = ['planned', 'in_progress', 'blocked', 'delivered', 'closed'] as const;
export const PROJECT_HEALTH = ['unknown', 'green', 'amber', 'red'] as const;
export const MILESTONE_STATUSES = ['pending', 'reached', 'missed'] as const;
export const DELIVERABLE_KINDS = ['document', 'access', 'training', 'handover', 'other'] as const;
export const DELIVERABLE_STATUSES = ['pending', 'shared', 'accepted', 'rejected'] as const;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * True when a supplied string is longer than the column allows.
 *
 * `text()` truncates so that a value always fits, but a name cut from 250 characters to 200 is
 * stored as words the author did not write, and the screen then shows the shortened version back as
 * if it were theirs. A save that is handed a longer value refuses it instead.
 */
export function overlong(value: unknown, max: number): boolean {
  return typeof value === 'string' && value.trim().length > max;
}

/**
 * The text fields a save accepts, with the length each is allowed. The refusal is generated from
 * this list rather than written out per field, so a field added here is checked everywhere.
 */
const PROJECT_TEXT_FIELDS: ReadonlyArray<readonly [key: string, max: number]> = [
  ['name', 200],
  ['clientName', 200],
  ['handoverNotes', 4000],
];

/** A milestone and a deliverable carry one text field, and it is the same length as a project name. */
const NAME_TEXT_FIELDS: ReadonlyArray<readonly [key: string, max: number]> = [['name', 200]];

function fail(status: number, error: string, code?: string): DbApiResult {
  return { status, body: code ? { error, code } : { error } };
}

/** The refusal for a set of overlong fields, or null when every named field fits. */
function tooLongFailure(payload: Record<string, unknown>, fields: ReadonlyArray<readonly [key: string, max: number]>) {
  const overlongFields = fields
    .filter(([key, max]) => key in payload && overlong(payload[key], max))
    .map(([key]) => key);
  return overlongFields.length ? fail(400, `Too long: ${overlongFields.join(', ')}.`, 'too_long') : null;
}
/** One of `allowed`, or the fallback when the payload did not name one. Pure, so it is tested. */
export function oneOf<T extends readonly string[]>(
  value: unknown,
  allowed: T,
  fallback: T[number],
): T[number] {
  const candidate = text(value, 40);
  return (allowed as readonly string[]).includes(candidate) ? (candidate as T[number]) : fallback;
}

/** An ISO date the database can hold, or null. A malformed date is refused rather than dropped. */
export function isoOrNull(value: unknown): string | null {
  const raw = text(value, 40);
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

interface ProjectRow {
  id: string;
  workspace_id: string;
  name: string;
  client_name: string;
  handover_notes: string;
  status: string;
  health: string;
  sla_target_days: number | null;
  started_at: Date | null;
  due_at: Date | null;
  created_at: Date;
  updated_at: Date;
  milestone_count?: string;
  deliverable_count?: string;
  cursor_updated_at?: string;
}

const PROJECT_COLUMNS = `p.id, p.workspace_id, p.name, p.client_name, p.handover_notes, p.status,
  p.health, p.sla_target_days, p.started_at, p.due_at, p.created_at, p.updated_at`;

function toProject(row: ProjectRow) {
  return {
    id: row.id,
    name: row.name,
    clientName: row.client_name,
    handoverNotes: row.handover_notes,
    status: row.status,
    health: row.health,
    slaTargetDays: row.sla_target_days,
    startedAt: row.started_at,
    dueAt: row.due_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    milestoneCount: row.milestone_count === undefined ? undefined : Number(row.milestone_count),
    deliverableCount: row.deliverable_count === undefined ? undefined : Number(row.deliverable_count),
  };
}

export async function deliveryProjectsPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const params: unknown[] = [user.uid];
  const clauses = ['p.workspace_id = $1'];
  const status = text(payload.status, 20);
  if (status && status !== 'all') {
    // A typo used to reach the query and come back as an empty list, which reads as "no projects".
    // Refusing it here is what solutions.ts already does with its status filter.
    if (!(PROJECT_STATUSES as readonly string[]).includes(status)) {
      return fail(400, 'Unsupported project status.', 'invalid_status');
    }
    params.push(status);
    clauses.push(`p.status = $${params.length}`);
  }
  const search = text(payload.search, 120);
  if (search) {
    params.push(`%${search}%`);
    const searchParam = `$${params.length}`;
    clauses.push(`(p.name ilike ${searchParam} or p.client_name ilike ${searchParam}
      or exists (select 1 from crm.companies search_company
        where search_company.workspace_id = $1 and search_company.id = p.company_id
          and (coalesce(search_company.name_ar, '') ilike ${searchParam}
            or coalesce(search_company.name_en, '') ilike ${searchParam})))`);
  }
  // The market and the place in the header are the client's. A project with no client has none, so
  // it is listed only when the whole workspace is read.
  const inScope = scopeClauses(payload, 'c', (value) => '$' + params.push(value));
  if (inScope.length) {
    clauses.push(`exists (select 1 from crm.companies c
       where c.workspace_id = $1 and c.id = p.company_id and ${inScope.join(' and ')})`);
  }
  const rawCursor = payload.cursor;
  if (rawCursor !== undefined && rawCursor !== null) {
    if (!rawCursor || typeof rawCursor !== 'object' || Array.isArray(rawCursor)) {
      return fail(400, 'The project page cursor is invalid.', 'invalid_cursor');
    }
    const cursor = asRecord(rawCursor);
    const cursorId = text(cursor.id, 80);
    const cursorAt = text(cursor.updatedAt, 40);
    const parsedCursorAt = new Date(cursorAt);
    if (!cursorId || !cursorAt || Number.isNaN(parsedCursorAt.getTime())) {
      return fail(400, 'The project page cursor is invalid.', 'invalid_cursor');
    }
    // Keep the database's microseconds, which a JavaScript Date would round down.
    params.push(cursorAt, cursorId);
    clauses.push(`(p.updated_at, p.id) < ($${params.length - 1}::timestamptz, $${params.length})`);
  }
  const limit = Math.min(Math.max(Math.trunc(Number(payload.limit)) || 50, 1), 100);
  params.push(limit + 1);
  const rows = await getDbPool().query<ProjectRow & {
    company_id: string | null; company_name_ar: string | null; company_name_en: string | null;
    opportunity_id: string | null; opportunity_name: string | null;
  }>(
    `select ${PROJECT_COLUMNS}, p.company_id, p.opportunity_id,
            to_char(p.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor_updated_at,
            c.name_ar as company_name_ar, c.name_en as company_name_en, o.title as opportunity_name,
            (select count(*) from crm.delivery_milestones m
              where m.workspace_id = p.workspace_id and m.project_id = p.id) as milestone_count,
            (select count(*) from crm.delivery_deliverables d
              where d.workspace_id = p.workspace_id and d.project_id = p.id) as deliverable_count
       from crm.delivery_projects p
       left join crm.companies c on c.workspace_id = p.workspace_id and c.id = p.company_id
       left join crm.opportunities o on o.workspace_id = p.workspace_id and o.id = p.opportunity_id
      where ${clauses.join(' and ')}
      order by p.updated_at desc, p.id desc
      limit $${params.length}`,
    params,
  );
  const hasMore = rows.rows.length > limit;
  const page = hasMore ? rows.rows.slice(0, limit) : rows.rows;
  const last = page[page.length - 1];
  return {
    status: 200,
    body: {
      projects: page.map((row) => ({
        ...toProject(row),
        companyId: row.company_id,
        companyNameAr: row.company_name_ar,
        companyNameEn: row.company_name_en,
        companyName: row.company_name_ar || row.company_name_en || '',
        opportunityId: row.opportunity_id,
        opportunityName: row.opportunity_name,
      })),
      hasMore,
      nextCursor: hasMore && last ? { updatedAt: last.cursor_updated_at ?? last.updated_at, id: last.id } : null,
    },
  };
}

export async function deliveryProjectGet(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which project?', 'no_id');
  const pool = getDbPool();
  // The two links are read with the project, and with the names they point at: a screen that showed
  // only ids would make the reader go and look them up somewhere else.
  const found = await pool.query<
    ProjectRow & {
      company_id: string | null;
      opportunity_id: string | null;
      selected_proposal_id: string | null;
      company_name_ar: string | null;
      company_name_en: string | null;
      opportunity_name: string | null;
    }
  >(
    `select ${PROJECT_COLUMNS}, p.company_id, p.opportunity_id, p.selected_proposal_id,
            c.name_ar as company_name_ar, c.name_en as company_name_en,
            o.title as opportunity_name
       from crm.delivery_projects p
       left join crm.companies c on c.workspace_id = p.workspace_id and c.id = p.company_id
       left join crm.opportunities o on o.workspace_id = p.workspace_id and o.id = p.opportunity_id
      where p.id = $1 and p.workspace_id = $2`,
    [id, user.uid],
  );
  const row = found.rows[0];
  if (!row) return fail(404, 'No such project.', 'not_found');
  const [milestones, deliverables, delivers, costLedger, expansions, blueprints] = await Promise.all([
    pool.query<{ id: string; name: string; position: number; status: string; due_at: Date | null; reached_at: Date | null }>(
      `select id, name, position, status, due_at, reached_at from crm.delivery_milestones
        where workspace_id = $1 and project_id = $2 order by position, created_at`,
      [user.uid, id],
    ),
    pool.query<{ id: string; name: string; kind: string; status: string; milestone_id: string | null; created_at: Date }>(
      `select id, name, kind, status, milestone_id, created_at from crm.delivery_deliverables
        where workspace_id = $1 and project_id = $2 order by created_at, id`,
      [user.uid, id],
    ),
    projectDelivers(user.uid, row.opportunity_id, row.company_id, row.selected_proposal_id),
    projectCostLedger(pool, user.uid, id),
    deliveryExpansions(user.uid, id),
    // Read the original blueprint steps through the explicit handoff link. Delivery does not copy them.
    pool.query(
      `select b.id, b.brief_id as "briefId", b.summary, b.status,
              coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'detail', s.detail,
                'position', s.position, 'estimateDays', s.estimate_days) order by s.position, s.id)
                filter (where s.id is not null), '[]'::jsonb) as steps
         from crm.solution_blueprints b
         left join crm.solution_blueprint_steps s on s.workspace_id = b.workspace_id and s.blueprint_id = b.id
        where b.workspace_id = $1 and b.handoff_project_id = $2
        group by b.id, b.brief_id, b.summary, b.status order by b.id`,
      [user.uid, id],
    ),
  ]);
  return {
    status: 200,
    body: {
      project: {
        ...toProject(row),
        companyId: row.company_id,
        companyNameAr: row.company_name_ar,
        companyNameEn: row.company_name_en,
        companyName: row.company_name_ar || row.company_name_en || '',
        opportunityId: row.opportunity_id,
        opportunityName: row.opportunity_name,
      },
      milestones: milestones.rows.map((item) => ({
        id: item.id,
        name: item.name,
        position: item.position,
        status: item.status,
        dueAt: item.due_at,
        reachedAt: item.reached_at,
      })),
      delivers,
      costLedger,
      expansions,
      blueprints: blueprints.rows,
      deliverables: deliverables.rows.map((item) => ({
        id: item.id,
        name: item.name,
        kind: item.kind,
        status: item.status,
        milestoneId: item.milestone_id,
        createdAt: item.created_at,
      })),
    },
  };
}

/**
 * What a project delivers, inherited from the proposal its client accepted (BR-70): the market
 * systems that the proposal's plan and add-ons are the service for, in the client's own market.
 * A selected accepted proposal defines scope. For legacy projects without a selection, only an
 * unambiguous proposal is inferred. Revisions are read from the canonical proposal.
 */
async function projectDelivers(
  workspaceId: string,
  opportunityId: string | null,
  companyId: string | null,
  selectedProposalId: string | null,
): Promise<{
  proposal: { id: string; reference: string | null; status: string } | null;
  ambiguous?: boolean;
  selectedProposalId?: string | null;
  proposalOptions?: Array<{ id: string; reference: string | null; status: string }>;
  systems: { id: string; nameAr: string; nameEn: string; category: string }[];
}> {
  if (!opportunityId) return { proposal: null, systems: [] };
  const pool = getDbPool();
  const [candidateResult, optionsResult] = await Promise.all([
    pool.query<{ id: string; reference: string | null; status: string; tier_id: string; addon_ids: string[]; company_id: string }>(
      `select id, reference, status, tier_id, addon_ids, company_id from crm.commercial_proposals
          where workspace_id = $1 and opportunity_id = $2
            and (status in ('accepted', 'issued') or (id = $4 and status = 'superseded'))
          and ($3::text is null or company_id = $3) and ($4::text is null or id = $4)
        order by status = 'accepted' desc, coalesce(decided_at, issued_at) desc, id limit 2`,
      [workspaceId, opportunityId, companyId, selectedProposalId],
    ),
    pool.query<{ id: string; reference: string | null; status: string }>(
      `select id, reference, status from crm.commercial_proposals
          where workspace_id = $1 and opportunity_id = $2
            and (status = 'accepted' or (id = $4 and status = 'superseded'))
          and ($3::text is null or company_id = $3)
          order by decided_at desc nulls last, id`, [workspaceId, opportunityId, companyId, selectedProposalId],
    ),
  ]);
  const candidates = candidateResult.rows;
  const selection = { selectedProposalId, proposalOptions: optionsResult.rows };
  const proposal = candidates[0];
  if (!proposal) return { proposal: null, systems: [], ...selection };
  if (candidates[1]?.status === proposal.status) return { proposal: null, systems: [], ambiguous: true, ...selection };
  const systems = await pool.query<{ id: string; nameAr: string; nameEn: string; category: string }>(
    `select s.id, s.name_ar as "nameAr", s.name_en as "nameEn", s.category
       from crm.market_systems s
       join crm.companies c on c.workspace_id = s.workspace_id and c.id = $2
      where s.workspace_id = $1 and s.is_active
        and (s.plan_id = $3 or s.addon_id = any($4::text[]))
        and (c.sector_id is null or s.sector_id in (
              select held.id from crm.sectors held where held.workspace_id = c.workspace_id and held.id = c.sector_id
               union all
              select held.parent_id from crm.sectors held where held.workspace_id = c.workspace_id and held.id = c.sector_id
               union all
              select niche.parent_id from crm.sectors held
                join crm.sectors niche on niche.workspace_id = held.workspace_id and niche.id = held.parent_id
               where held.workspace_id = c.workspace_id and held.id = c.sector_id))
      order by s.position, s.name_ar`,
    [workspaceId, proposal.company_id, proposal.tier_id, proposal.addon_ids ?? []],
  );
  return {
    proposal: { id: proposal.id, reference: proposal.reference, status: proposal.status },
    systems: systems.rows,
    ...selection,
  };
}

export async function deliveryProjectSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  if ('costEntry' in payload) return recordProjectCost(user, asRecord(payload.costEntry));
  const pool = getDbPool();
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const requestedId = text(payload.id, 80);
  if ('name' in payload && !text(payload.name, 200)) {
    return fail(400, 'A project name is required.', 'name_required');
  }
  const tooLong = tooLongFailure(payload, PROJECT_TEXT_FIELDS);
  if (tooLong) return tooLong;
  const sla = Number(payload.slaTargetDays);
  const slaDays = Number.isFinite(sla) && sla >= 1 && sla <= 2147483647 ? Math.trunc(sla) : null;
  // A field the request names must be usable. An explicit empty value clears the column, which is a
  // decision; a malformed one used to be written as null, which silently deleted what was stored.
  const invalid = [
    // A status or a health the request names must be one the schema allows. Falling back wrote the
    // default over the stored value and answered 200, so an update to an unknown status silently
    // reset a project from in_progress to planned. An absent field still falls back, which is the
    // point of a partial update.
    'status' in payload && !(PROJECT_STATUSES as readonly string[]).includes(text(payload.status, 40)) ? 'status' : '',
    'health' in payload && !(PROJECT_HEALTH as readonly string[]).includes(text(payload.health, 40)) ? 'health' : '',
    'startedAt' in payload && text(payload.startedAt, 40) && !isoOrNull(payload.startedAt) ? 'startedAt' : '',
    'dueAt' in payload && text(payload.dueAt, 40) && !isoOrNull(payload.dueAt) ? 'dueAt' : '',
    'slaTargetDays' in payload && text(payload.slaTargetDays, 20) && slaDays === null ? 'slaTargetDays' : '',
  ].filter(Boolean);
  if (invalid.length) {
    return fail(400, `Invalid value for ${invalid.join(', ')}.`, 'invalid_field');
  }
  const fields: Array<[string, string, unknown]> = [
    ['name', 'name', text(payload.name, 200)],
    ['clientName', 'client_name', text(payload.clientName, 200)],
    ['handoverNotes', 'handover_notes', text(payload.handoverNotes)],
    ['status', 'status', oneOf(payload.status, PROJECT_STATUSES, 'planned')],
    ['health', 'health', oneOf(payload.health, PROJECT_HEALTH, 'unknown')],
    ['slaTargetDays', 'sla_target_days', slaDays],
    ['startedAt', 'started_at', isoOrNull(payload.startedAt)],
    ['dueAt', 'due_at', isoOrNull(payload.dueAt)],
  ];
  if (requestedId) {
    // Update only supplied fields, so concurrent edits to different fields do not overwrite one another.
    const values: unknown[] = [requestedId, user.uid];
    const assignments = fields.filter(([key]) => key in payload).map(([, column, value]) => {
      values.push(value);
      return `${column} = $${values.length}`;
    });
    if (!assignments.length) return fail(400, 'No project fields were supplied.', 'no_fields');
    assignments.push('updated_at = now()');
    const saved = await pool.query<ProjectRow>(
      `update crm.delivery_projects set ${assignments.join(', ')}
       where id = $1 and workspace_id = $2 returning ${PROJECT_COLUMNS.replaceAll('p.', '')}`, values,
    );
    if (!saved.rows[0]) return fail(404, 'No such project.', 'not_found');
    return { status: 200, body: { project: toProject(saved.rows[0]) } };
  }
  const opportunityId = text(payload.opportunityId, 80);
  if (opportunityId) return createFromOpportunity(user, payload, fields, opportunityId);
  if (!text(payload.name, 200)) return fail(400, 'A project name is required.', 'name_required');
  const saved = await pool.query<ProjectRow>(
    `insert into crm.delivery_projects
       (id, workspace_id, name, client_name, handover_notes, status, health, sla_target_days,
        started_at, due_at, created_by_uid)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $2)
     returning ${PROJECT_COLUMNS.replaceAll('p.', '')}`,
    [randomUUID(), user.uid, ...fields.map(([, , value]) => value)],
  );
  return { status: 200, body: { project: toProject(saved.rows[0]) } };
}

function projectExists(): DbApiResult {
  return fail(409, 'This opportunity already has a delivery project.', 'project_exists');
}

/** Whether a write was refused by 0054's unique index on the workspace and opportunity. */
function isDuplicateOpportunity(error: unknown): boolean {
  const { code, constraint } = error as { code?: string; constraint?: string };
  return code === '23505' && constraint === 'delivery_projects_ws_opportunity_uidx';
}

/**
 * Open the delivery project of a deal that was won.
 *
 * The deal already names the client and the work, so the project takes the opportunity's title, its
 * company and the company's name, and a value the request supplies wins over them. The opportunity is
 * locked while the check and the insert run, so two people handing over the same deal at once end
 * with one project: the second is told it exists rather than given a duplicate to clean up.
 */
async function createFromOpportunity(
  user: AuthUser,
  payload: Record<string, unknown>,
  fields: ReadonlyArray<readonly [key: string, column: string, value: unknown]>,
  opportunityId: string,
): Promise<DbApiResult> {
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const found = await client.query<{ title: string; status: string; company_id: string | null; company_name: string }>(
      `select o.title, o.status, c.id as company_id,
              coalesce(nullif(c.name_ar, ''), nullif(c.name_en, ''), o.company_name) as company_name
         from crm.opportunities o
         left join crm.companies c on c.workspace_id = o.workspace_id and c.id = o.company_id
        where o.workspace_id = $1 and o.id = $2 and not o.is_deleted
          for update of o`,
      [user.uid, opportunityId],
    );
    const deal = found.rows[0];
    let refusal: DbApiResult | null = null;
    if (!deal) refusal = fail(400, 'That opportunity is not in this workspace.', 'bad_opportunity');
    else if (deal.status !== 'won') refusal = fail(409, 'Only a won opportunity can be handed over.', 'opportunity_not_won');
    else {
      const existing = await client.query<{ id: string }>(
        'select id from crm.delivery_projects where workspace_id = $1 and opportunity_id = $2 limit 1',
        [user.uid, opportunityId],
      );
      if (existing.rows[0]) refusal = projectExists();
    }
    if (refusal || !deal) {
      await client.query('rollback');
      return refusal ?? fail(400, 'That opportunity is not in this workspace.', 'bad_opportunity');
    }
    const inherited: Record<string, string> = {
      name: text(deal.title, 200),
      clientName: text(deal.company_name, 200),
    };
    // The project and its audit row go in one statement, the way the checklist paths in this file do:
    // this is the write that turns a won deal into a project, and a project that appears with no
    // record of who opened it, from which opportunity, is the case an audit trail exists to prevent.
    // PROJECT_COLUMNS leaves the two links out, so the audit row adds them by name.
    const saved = await client.query<ProjectRow>(
      `with inserted as (
         insert into crm.delivery_projects
           (id, workspace_id, name, client_name, handover_notes, status, health, sla_target_days,
            started_at, due_at, company_id, opportunity_id, created_by_uid)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $2)
         returning ${PROJECT_COLUMNS.replaceAll('p.', '')}
       ), audited as (
         insert into crm.audit_logs
           (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
            previous_values, new_values, changed_fields)
         select $13, $2, 'user', $14, 'delivery_project_created', 'delivery_projects', inserted.id,
                null,
                to_jsonb(inserted) || jsonb_build_object('company_id', $11::text, 'opportunity_id', $12::text),
                array['delivery_projects']::text[]
           from inserted
         returning id
       )
       select * from inserted`,
      [
        randomUUID(),
        user.uid,
        ...fields.map(([key, , value]) => (key in inherited && !text(payload[key]) ? inherited[key] : value)),
        deal.company_id,
        opportunityId,
        randomUUID(),
        user.email ?? user.uid,
      ],
    );
    await client.query('commit');
    return { status: 200, body: { project: toProject(saved.rows[0]) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    // The lock above holds off another handover, not a manual link, which 0054's unique index refuses.
    if (isDuplicateOpportunity(error)) return projectExists();
    throw error;
  } finally {
    client.release();
  }
}

/** The fields a save names whose value the schema would not accept. An absent field is never here. */
function invalidChoices(payload: Record<string, unknown>, choices: Record<string, readonly string[]>): string[] {
  return Object.entries(choices)
    .filter(([key, allowed]) => key in payload && !allowed.includes(text(payload[key], 40)))
    .map(([key]) => key);
}

interface MilestoneRow {
  id: string;
  name: string;
  position: number;
  status: string;
  due_at: Date | null;
  reached_at: Date | null;
}

function toMilestone(row: MilestoneRow) {
  return {
    id: row.id,
    name: row.name,
    position: row.position,
    status: row.status,
    dueAt: row.due_at,
    reachedAt: row.reached_at,
  };
}

export async function deliveryMilestoneSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const projectId = text(payload.projectId, 80);
  if (!projectId) return fail(400, 'Which project?', 'no_project');
  const id = text(payload.id, 80);
  const name = text(payload.name, 200);
  if (!name && (!id || 'name' in payload)) return fail(400, 'A milestone name is required.', 'name_required');
  const tooLong = tooLongFailure(payload, NAME_TEXT_FIELDS);
  if (tooLong) return tooLong;
  const invalid = invalidChoices(payload, { status: MILESTONE_STATUSES });
  if ('dueAt' in payload && text(payload.dueAt, 40) && !isoOrNull(payload.dueAt)) invalid.push('dueAt');
  if (invalid.length) return fail(400, `Invalid value for ${invalid.join(', ')}.`, 'invalid_field');
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const pool = getDbPool();
  if (id) {
    // `reached_at` is the server's record of when the status became "reached": repeating the status
    // keeps the first date, and moving away from it clears a date that is no longer true.
    const updated = await pool.query<MilestoneRow>(
      `update crm.delivery_milestones
          set name = case when $4 then $5 else name end,
              status = case when $6 then $7 else status end,
              due_at = case when $8 then $9::timestamptz else due_at end,
              reached_at = case when not $6 then reached_at
                                when $7 = 'reached' then coalesce(reached_at, now())
                                else null end
        where workspace_id = $1 and project_id = $2 and id = $3
        returning id, name, position, status, due_at, reached_at`,
      [
        user.uid,
        projectId,
        id,
        'name' in payload,
        name,
        'status' in payload,
        oneOf(payload.status, MILESTONE_STATUSES, 'pending'),
        'dueAt' in payload,
        isoOrNull(payload.dueAt),
      ],
    );
    if (!updated.rows[0]) return fail(404, 'No such milestone.', 'not_found');
    return { status: 200, body: { milestone: toMilestone(updated.rows[0]) } };
  }
  // The position is allocated under a lock on the project row. Reading max(position) and inserting
  // in two separate statements lets two concurrent adds read the same number and collide; the lock
  // serialises them per project, which is the shape this repository already uses for allocations
  // (see reviseTemplate in api/_lib/workflows.ts). The unique index in the migration is the guard
  // that turns any future mistake into a failed write instead of two milestones sharing a number.
  const client = await pool.connect();
  let row: MilestoneRow;
  try {
    await client.query('begin');
    const project = await client.query(
      'select 1 from crm.delivery_projects where id = $1 and workspace_id = $2 for update',
      [projectId, user.uid],
    );
    if (!project.rowCount) {
      await client.query('rollback');
      return fail(404, 'No such project.', 'not_found');
    }
    const next = await client.query<{ position: number }>(
      'select coalesce(max(position), -1) + 1 as position from crm.delivery_milestones where workspace_id = $1 and project_id = $2',
      [user.uid, projectId],
    );
    const inserted = await client.query<MilestoneRow>(
      `insert into crm.delivery_milestones (id, workspace_id, project_id, name, position, status, due_at, reached_at, created_by_uid)
       values ($1, $2, $3, $4, $5, $6, $7, case when $6 = 'reached' then now() end, $2)
       returning id, name, position, status, due_at, reached_at`,
      [
        randomUUID(),
        user.uid,
        projectId,
        name,
        next.rows[0]?.position ?? 0,
        oneOf(payload.status, MILESTONE_STATUSES, 'pending'),
        isoOrNull(payload.dueAt),
      ],
    );
    row = inserted.rows[0];
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  return { status: 200, body: { milestone: toMilestone(row) } };
}

interface DeliverableRow {
  id: string;
  name: string;
  kind: string;
  status: string;
  milestone_id: string | null;
  created_at: Date;
}

function toDeliverable(row: DeliverableRow) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    status: row.status,
    milestoneId: row.milestone_id,
    createdAt: row.created_at,
  };
}

export async function deliveryDeliverableSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const projectId = text(payload.projectId, 80);
  if (!projectId) return fail(400, 'Which project?', 'no_project');
  const id = text(payload.id, 80);
  const name = text(payload.name, 200);
  if (!name && (!id || 'name' in payload)) return fail(400, 'A deliverable name is required.', 'name_required');
  const tooLong = tooLongFailure(payload, NAME_TEXT_FIELDS);
  if (tooLong) return tooLong;
  const invalid = invalidChoices(payload, { kind: DELIVERABLE_KINDS, status: DELIVERABLE_STATUSES });
  if (invalid.length) return fail(400, `Invalid value for ${invalid.join(', ')}.`, 'invalid_field');
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const pool = getDbPool();
  const project = await pool.query('select 1 from crm.delivery_projects where id = $1 and workspace_id = $2', [projectId, user.uid]);
  if (!project.rowCount) return fail(404, 'No such project.', 'not_found');
  // Check the project association here for a clear error; the composite foreign key also enforces it.
  const milestoneId = text(payload.milestoneId, 80) || null;
  if (milestoneId) {
    const milestone = await pool.query(
      'select 1 from crm.delivery_milestones where id = $1 and workspace_id = $2 and project_id = $3',
      [milestoneId, user.uid, projectId],
    );
    if (!milestone.rowCount) return fail(400, 'Unknown milestone for this project.', 'bad_milestone');
  }
  if (id) {
    // `shared_at` follows the status the way a milestone's `reached_at` does: it is set the first time
    // the client was given the item, kept through their decision, and cleared if it goes back.
    const updated = await pool.query<DeliverableRow>(
      `update crm.delivery_deliverables
          set name = case when $4 then $5 else name end,
              kind = case when $6 then $7 else kind end,
              status = case when $8 then $9 else status end,
              milestone_id = case when $10 then $11::text else milestone_id end,
              shared_at = case when not $8 then shared_at
                               when $9 = 'pending' then null
                               else coalesce(shared_at, now()) end
        where workspace_id = $1 and project_id = $2 and id = $3
        returning id, name, kind, status, milestone_id, created_at`,
      [
        user.uid,
        projectId,
        id,
        'name' in payload,
        name,
        'kind' in payload,
        oneOf(payload.kind, DELIVERABLE_KINDS, 'document'),
        'status' in payload,
        oneOf(payload.status, DELIVERABLE_STATUSES, 'pending'),
        'milestoneId' in payload,
        milestoneId,
      ],
    );
    if (!updated.rows[0]) return fail(404, 'No such deliverable.', 'not_found');
    return { status: 200, body: { deliverable: toDeliverable(updated.rows[0]) } };
  }
  const inserted = await pool.query<DeliverableRow>(
    `insert into crm.delivery_deliverables (id, workspace_id, project_id, milestone_id, name, kind, status, shared_at, created_by_uid)
     values ($1, $2, $3, $4, $5, $6, $7, case when $7 <> 'pending' then now() end, $2)
     returning id, name, kind, status, milestone_id, created_at`,
    [
      randomUUID(),
      user.uid,
      projectId,
      milestoneId,
      name,
      oneOf(payload.kind, DELIVERABLE_KINDS, 'document'),
      oneOf(payload.status, DELIVERABLE_STATUSES, 'pending'),
    ],
  );
  return { status: 200, body: { deliverable: toDeliverable(inserted.rows[0]) } };
}

/**
 * Point a project at the company it is for, and at the opportunity that sold it.
 *
 * `client_name` was a string someone typed, so a project could not be opened from the company it
 * belongs to and could not be counted against the deal that produced it. This is the link, and it
 * is a deliberate clear as well: a supplied empty value unsets the link, an absent field leaves it
 * alone, and a value the workspace does not own is refused rather than written and discovered later
 * by a join that finds nothing.
 */
export async function deliveryProjectLink(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const projectId = text(payload.id, 80);
  if (!projectId) return fail(400, 'Which project?', 'no_project');

  const companySupplied = Object.prototype.hasOwnProperty.call(payload, 'companyId');
  const opportunitySupplied = Object.prototype.hasOwnProperty.call(payload, 'opportunityId');
  const proposalSupplied = Object.prototype.hasOwnProperty.call(payload, 'selectedProposalId');
  if (proposalSupplied) {
    if (companySupplied || opportunitySupplied) return fail(400, 'Select the proposal separately from project links.', 'separate_selection');
    if (payload.selectedProposalId !== null && (typeof payload.selectedProposalId !== 'string' || !text(payload.selectedProposalId, 80)))
      return fail(400, 'Choose an accepted proposal.', 'bad_proposal');
    const selected = payload.selectedProposalId === null ? null : text(payload.selectedProposalId, 80);
    const pool = getDbPool();
    const updated = await pool.query<{ selected_proposal_id: string | null }>(
      `update crm.delivery_projects p set selected_proposal_id = $3, updated_at = now()
        where p.workspace_id = $1 and p.id = $2 and ($3::text is null or exists (
          select 1 from crm.commercial_proposals q where q.workspace_id = p.workspace_id
            and q.opportunity_id = p.opportunity_id and q.id = $3 and q.status = 'accepted'
            and (p.company_id is null or q.company_id = p.company_id)))
        returning selected_proposal_id`, [user.uid, projectId, selected]);
    if (updated.rows[0]) return { status: 200, body: { project: { id: projectId, selectedProposalId: updated.rows[0].selected_proposal_id } } };
    const exists = await pool.query('select 1 from crm.delivery_projects where workspace_id = $1 and id = $2', [user.uid, projectId]);
    return exists.rowCount ? fail(400, 'Choose an accepted proposal for this project opportunity.', 'bad_proposal')
      : fail(404, 'That project is not in this workspace.', 'not_found');
  }
  if (!companySupplied && !opportunitySupplied) {
    return fail(400, 'Nothing to link.', 'no_link');
  }
  const companyId = companySupplied ? text(payload.companyId, 80) || null : undefined;
  const opportunityId = opportunitySupplied ? text(payload.opportunityId, 80) || null : undefined;

  const pool = getDbPool();
  // Both parents are checked in one statement, so a link is never written against a company the
  // workspace does not own, and the project is confirmed to be the workspace's own before either.
  const found = await pool.query<{ company_ok: boolean; opportunity_ok: boolean; selection_ok: boolean }>(
    `select
       ($2::text is null or exists (
          select 1 from crm.companies where workspace_id = $1 and id = $2)) as company_ok,
       ($3::text is null or exists (
            select 1 from crm.opportunities where workspace_id = $1 and id = $3)) as opportunity_ok,
         ($2::text is null or selected_proposal_id is null or exists (
            select 1 from crm.commercial_proposals q where q.workspace_id = $1
              and q.id = selected_proposal_id and q.company_id = $2)) as selection_ok
     from crm.delivery_projects
     where workspace_id = $1 and id = $4`,
    [user.uid, companyId ?? null, opportunityId ?? null, projectId],
  );
  if (!found.rowCount) return fail(404, 'That project is not in this workspace.', 'not_found');
  const checks = found.rows[0];
  if (companyId !== undefined && companyId !== null && !checks.company_ok) {
    return fail(400, 'That company is not in this workspace.', 'bad_company');
  }
  if (opportunityId !== undefined && opportunityId !== null && !checks.opportunity_ok) {
    return fail(400, 'That opportunity is not in this workspace.', 'bad_opportunity');
  }
  if (!checks.selection_ok) return fail(409, 'Clear the selected proposal before changing the company.', 'proposal_selected');

  let updated: { rows: Array<{ company_id: string | null; opportunity_id: string | null }> };
  try {
    updated = await pool.query<{ company_id: string | null; opportunity_id: string | null }>(
      `update crm.delivery_projects
          set company_id = case when $3 then $4::text else company_id end,
              opportunity_id = case when $5 then $6::text else opportunity_id end,
              updated_at = now()
        where workspace_id = $1 and id = $2
        returning company_id, opportunity_id`,
      [user.uid, projectId, companySupplied, companyId ?? null, opportunitySupplied, opportunityId ?? null],
    );
  } catch (error) {
    // 0054's unique index is what makes this a race-free rule, so the refusal has to come back as a
    // sentence rather than as a constraint name inside a 500.
    if (isDuplicateOpportunity(error)) return projectExists();
    if (['delivery_projects_selected_proposal_fk', 'delivery_projects_selected_proposal_opportunity_ck'].includes((error as { constraint?: string }).constraint ?? ''))
      return fail(409, 'Clear the selected proposal before changing the opportunity.', 'proposal_selected');
    throw error;
  }
  const row = updated.rows[0];
  return {
    status: 200,
    body: { project: { id: projectId, companyId: row.company_id, opportunityId: row.opportunity_id } },
  };
}

export const CHECKLIST_STATES = ['pending', 'met', 'waived'] as const;

/**
 * The two lists a project keeps: what a handover is judged against, and what brings the client on
 * board. A request that names neither means the first, which was the only one before 0052.
 */
export const CHECKLIST_KINDS = ['qualification', 'onboarding'] as const;

/** One checklist of one project, in the order its lines were written. */
export async function deliveryChecklistPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const projectId = text(payload.projectId, 80);
  if (!projectId) return fail(400, 'Which project?', 'no_project');
  if (invalidChoices(payload, { kind: CHECKLIST_KINDS }).length) {
    return fail(400, 'Invalid value for kind.', 'invalid_field');
  }
  const kind = oneOf(payload.kind, CHECKLIST_KINDS, 'qualification');
  const result = await getDbPool().query<{
    id: string;
    label: string;
    state: string;
    note: string;
    position: number;
  }>(
    `select id, label, state, note, position
       from crm.delivery_checklist_items
      where workspace_id = $1 and project_id = $2 and kind = $3
      order by position asc, created_at asc`,
    [user.uid, projectId, kind],
  );
  return {
    status: 200,
    body: {
      items: result.rows.map((row) => ({
        id: row.id,
        label: row.label,
        state: row.state,
        note: row.note,
        position: row.position,
      })),
    },
  };
}

/**
 * Write one criterion of the checklist, and its audit row in the same statement.
 *
 * A checklist is what a handover is judged against, so "who said this was met, and when" is part of
 * the record: the update and its `crm.audit_logs` insert go together, which is the rule every
 * mutating action in this repository follows. A supplied id updates that row in this workspace; no
 * id appends one at the end, with the position allocated under the same lock the milestones use so
 * two adds cannot take the same number. The kind decides which list a new line joins; an existing
 * line stays in the list it was written in.
 */
export async function deliveryChecklistSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const projectId = text(payload.projectId, 80);
  if (!projectId) return fail(400, 'Which project?', 'no_project');
  const label = text(payload.label, 200);
  const id = text(payload.id, 80);
  if (!id && !label) return fail(400, 'A criterion needs a label.', 'label_required');
  if (overlong(payload.label, 200)) return fail(400, 'Too long: label.', 'too_long');
  if (overlong(payload.note, 2000)) return fail(400, 'Too long: note.', 'too_long');
  const invalid = invalidChoices(payload, { state: CHECKLIST_STATES, kind: CHECKLIST_KINDS });
  if (invalid.length) return fail(400, `Invalid value for ${invalid.join(', ')}.`, 'invalid_field');
  const kind = oneOf(payload.kind, CHECKLIST_KINDS, 'qualification');
  const state = oneOf(payload.state, CHECKLIST_STATES, 'pending');
  const note = text(payload.note, 2000);

  const pool = getDbPool();
  const client = await pool.connect();
  try {
    await client.query('begin');
    const project = await client.query(
      'select 1 from crm.delivery_projects where id = $1 and workspace_id = $2 for update',
      [projectId, user.uid],
    );
    if (!project.rowCount) {
      await client.query('rollback');
      return fail(404, 'No such project.', 'not_found');
    }

    const actor = user.email ?? user.uid;
    let row: { id: string; label: string; state: string; note: string; position: number } | undefined;
    if (id) {
      const updated = await client.query<{ id: string; label: string; state: string; note: string; position: number }>(
        `with previous as (
           select label, state, note from crm.delivery_checklist_items
            where workspace_id = $1 and project_id = $2 and id = $3
         ), changed as (
           update crm.delivery_checklist_items
              set label = coalesce(nullif($4::text, ''), label),
                  state = case when $9 then $5 else state end,
                  note = case when $10 then $6 else note end,
                  updated_at = now()
            where workspace_id = $1 and project_id = $2 and id = $3
            returning id, label, state, note, position
         ), recorded as (
           insert into crm.audit_logs
             (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
              previous_values, new_values, changed_fields)
           select $8, $1, 'user', $7, 'delivery_checklist_item_updated', 'delivery_checklist_items', changed.id,
                  to_jsonb(previous), to_jsonb(changed), array['delivery_checklist_items']::text[]
             from changed left join previous on true
           returning id
         )
         select changed.* from changed`,
        [user.uid, projectId, id, label, state, note, actor, randomUUID(), 'state' in payload, 'note' in payload],
      );
      row = updated.rows[0];
      if (!row) {
        await client.query('rollback');
        return fail(404, 'No such criterion.', 'not_found');
      }
    } else {
      const next = await client.query<{ position: number }>(
        'select coalesce(max(position), -1) + 1 as position from crm.delivery_checklist_items where workspace_id = $1 and project_id = $2 and kind = $3',
        [user.uid, projectId, kind],
      );
      const inserted = await client.query<{ id: string; label: string; state: string; note: string; position: number }>(
        `with added as (
           insert into crm.delivery_checklist_items (id, workspace_id, project_id, label, state, note, position, kind, created_by_uid)
           values ($1, $2, $3, $4, $5, $6, $7, $10, $2)
           returning id, label, state, note, position, kind
         ), recorded as (
           insert into crm.audit_logs
             (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
              previous_values, new_values, changed_fields)
           select $9, $2, 'user', $8, 'delivery_checklist_item_added', 'delivery_checklist_items', added.id,
                  null, to_jsonb(added), array['delivery_checklist_items']::text[]
             from added
           returning id
         )
         select * from added`,
        [randomUUID(), user.uid, projectId, label, state, note, next.rows[0]?.position ?? 0, actor, randomUUID(), kind],
      );
      row = inserted.rows[0];
    }
    await client.query('commit');
    return {
      status: 200,
      body: {
        item: { id: row.id, label: row.label, state: row.state, note: row.note, position: row.position },
      },
    };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Enough for a real onboarding, and a bound on what one request can write. */
const MAX_ONBOARDING_STEPS = 20;

/**
 * Start a client's onboarding with its first list of steps.
 *
 * The steps arrive together or not at all, each with its audit row. The project is locked while the
 * check and the insert run, so a double click or two people starting at once leaves one list: the
 * second is told it has started. Steps added later go through `deliveryChecklistSave`.
 */
export async function deliveryOnboardingStart(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const projectId = text(payload.projectId, 80);
  if (!projectId) return fail(400, 'Which project?', 'no_project');
  const supplied: unknown[] = Array.isArray(payload.steps) ? payload.steps : [];
  if (supplied.some((step) => overlong(step, 200))) return fail(400, 'Too long: steps.', 'too_long');
  const steps = supplied.map((step) => text(step, 200));
  if (!steps.length || steps.length > MAX_ONBOARDING_STEPS || steps.some((step) => !step)) {
    return fail(400, `Onboarding starts with 1 to ${MAX_ONBOARDING_STEPS} named steps.`, 'invalid_steps');
  }
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const project = await client.query(
      'select 1 from crm.delivery_projects where id = $1 and workspace_id = $2 for update',
      [projectId, user.uid],
    );
    if (!project.rowCount) {
      await client.query('rollback');
      return fail(404, 'No such project.', 'not_found');
    }
    const started = await client.query(
      `select 1 from crm.delivery_checklist_items
        where workspace_id = $1 and project_id = $2 and kind = 'onboarding' limit 1`,
      [user.uid, projectId],
    );
    if (started.rowCount) {
      await client.query('rollback');
      return fail(409, 'Onboarding has already started for this project.', 'onboarding_started');
    }
    const inserted = await client.query<{ id: string; label: string; state: string; note: string; position: number }>(
      `with added as (
         insert into crm.delivery_checklist_items (workspace_id, project_id, label, position, kind, created_by_uid)
         select $1, $2, step.label, step.ordinality - 1, 'onboarding', $1
           from unnest($3::text[]) with ordinality as step (label, ordinality)
         returning id, label, state, note, position, kind
       ), recorded as (
         insert into crm.audit_logs
           (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
            previous_values, new_values, changed_fields)
         select gen_random_uuid()::text, $1, 'user', $4, 'delivery_checklist_item_added', 'delivery_checklist_items',
                added.id, null, to_jsonb(added), array['delivery_checklist_items']::text[]
           from added
         returning id
       )
       select id, label, state, note, position from added order by position`,
      [user.uid, projectId, steps, user.email ?? user.uid],
    );
    await client.query('commit');
    return { status: 200, body: { items: inserted.rows } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
