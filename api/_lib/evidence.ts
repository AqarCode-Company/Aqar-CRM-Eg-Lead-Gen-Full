/**
 * The Evidence Library: every source the workspace holds, and what each one supports.
 *
 * docs/architecture/general-plan.md lists "Evidence Library" under Application 02, Market Research.
 * The records already exist and are not duplicated here: `crm.evidence_sources` owns provenance
 * (migration 0001), `crm.competitor_evidence_links` records what a source supports, and 0038 added
 * the capability a service link substantiates. Evidence renders inside insights and overview today;
 * this module is the read that makes the sources themselves browsable, plus the three writes a
 * librarian needs - record a source, cite a source against a record, and withdraw a citation.
 *
 * No migration: 0001 and 0038 already carry the shape. The domain-ownership matrix asks for exactly
 * that - "reuse provenance; audit entity types before generalizing" - and the research lifecycle is
 * not approved as a migration (owner decision 8), so nothing here creates a second evidence table.
 *
 * Every statement is scoped by the authenticated workspace (`user.uid`), which the API derives from
 * the verified Firebase token, never from the request body. Every write carries its own audit row in
 * the same statement, so a citation cannot exist without the record of who made it.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

/** The entity types 0001 defines a link against. The list is the schema's, not this module's. */
export const EVIDENCE_ENTITY_TYPES = [
  'competitor',
  'service',
  'presence',
  'digital',
  'pricing',
  'review',
  'need',
  'pain',
  'finding',
] as const;
export type EvidenceEntityType = (typeof EVIDENCE_ENTITY_TYPES)[number];

/** The source vocabulary 0001 records in its column comment. The column itself has no check. */
export const EVIDENCE_SOURCE_TYPES = [
  'competitor_page',
  'product_page',
  'news',
  'reddit',
  'job_post',
  'sector_analysis',
  'other',
] as const;

/**
 * The table behind each entity type, and how a record of that type is named on a screen.
 *
 * Both are literals keyed by a value this module has already validated, so neither ever reaches SQL
 * from a request. `e.id` is the fallback label because a citation of a deleted record still has to
 * say which record it was.
 */
const ENTITY_TABLES: Record<EvidenceEntityType, { table: string; label: string }> = {
  competitor: {
    table: 'competitors',
    label: "coalesce(nullif(e.name_en, ''), nullif(e.name_ar, ''), nullif(e.display_name, ''), e.id)",
  },
  service: {
    table: 'competitor_services',
    label: "coalesce(nullif(e.name_en, ''), nullif(e.name_ar, ''), e.id)",
  },
  presence: {
    table: 'competitor_market_presence',
    label: 'coalesce(nullif(e.business_segment, \'\'), e.city_id, e.country_id, e.id)',
  },
  digital: {
    table: 'competitor_digital_presence',
    label: "coalesce(nullif(e.website_status, ''), e.id)",
  },
  pricing: {
    table: 'competitor_pricing_observations',
    label: "coalesce(nullif(e.package_name, ''), e.id)",
  },
  review: {
    table: 'competitor_reviews',
    label: "coalesce(nullif(e.platform, ''), 'review') || coalesce(' ' || e.rating::text, '')",
  },
  need: { table: 'market_needs', label: 'e.need' },
  pain: { table: 'market_pains', label: 'e.pain' },
  finding: { table: 'competitor_findings', label: 'e.title' },
};

const MAX_URL = 2000;
const MAX_TITLE = 300;
const MAX_PUBLISHER = 200;
const MAX_NOTES = 4000;
const MAX_CAPABILITY_KEY = 120;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function fail(status: number, error: string, code?: string): DbApiResult {
  return { status, body: code ? { error, code } : { error } };
}

/**
 * A date the caller supplied, or the reason it is not one.
 *
 * A value that is not a date is refused rather than written as null: null would silently delete the
 * stored one, which is how a malformed field once erased a real date on the delivery screens.
 */
function suppliedDate(value: unknown): { iso: string | null; invalid: boolean } {
  if (value === undefined) return { iso: null, invalid: false };
  if (value === null || value === '') return { iso: null, invalid: false };
  if (typeof value !== 'string') return { iso: null, invalid: true };
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? { iso: null, invalid: true } : { iso: parsed.toISOString(), invalid: false };
}

function oneOfEntityType(value: unknown): EvidenceEntityType | null {
  const candidate = text(value, 40);
  return (EVIDENCE_ENTITY_TYPES as readonly string[]).includes(candidate)
    ? (candidate as EvidenceEntityType)
    : null;
}

interface SourceRow {
  id: string;
  url: string;
  title: string | null;
  source_type: string | null;
  publisher: string | null;
  notes: string | null;
  fetched_at: Date | null;
  created_at: Date;
  updated_at: Date;
  page_changed_at?: Date | null;
  page_error?: string | null;
  citation_count?: string;
}

interface CitationRow {
  id: string;
  source_id: string;
  entity_type: string;
  entity_id: string;
  capability_key: string | null;
  entity_label: string | null;
  created_at: Date;
}

function toSource(row: SourceRow, citations: CitationRow[]) {
  return {
    id: row.id,
    url: row.url,
    title: row.title,
    sourceType: row.source_type,
    publisher: row.publisher,
    notes: row.notes,
    fetchedAt: row.fetched_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    pageChangedAt: row.page_changed_at ?? null,
    pageError: row.page_error ?? null,
    citationCount: Number(row.citation_count ?? citations.length),
    citations: citations.map((citation) => ({
      id: citation.id,
      entityType: citation.entity_type,
      entityId: citation.entity_id,
      capabilityKey: citation.capability_key,
      label: citation.entity_label,
      createdAt: citation.created_at,
    })),
  };
}

/**
 * The citations of one page of sources, with the name of the record each one supports.
 *
 * One query rather than one per source: nine branches of a union, each an index lookup on
 * `competitor_evidence_ws_entity_idx`'s sibling (`competitor_evidence_ws_unique` covers the source).
 */
function citationsSql(): string {
  return EVIDENCE_ENTITY_TYPES.map((type) => {
    const spec = ENTITY_TABLES[type];
    return `select l.id, l.source_id, l.entity_type, l.entity_id, l.capability_key, l.created_at,
                   ${spec.label} as entity_label
              from crm.competitor_evidence_links l
              left join crm.${spec.table} e
                on e.id = l.entity_id and e.workspace_id = l.workspace_id
             where l.workspace_id = $1 and l.entity_type = '${type}' and l.source_id = any($2::text[])`;
  }).join('\n             union all\n');
}

/**
 * One page of the library.
 *
 * `entityType` narrows to sources that cite a record of that type, which is the question a
 * researcher asks ("what evidence do we have about pricing?"); `search` matches the url, the title
 * and the publisher. The counts come back with the page so the screen can state the totals without a
 * second round trip, and `uncitedSources` is the provenance gap the library exists to show.
 */
export async function evidenceLibraryPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const params: unknown[] = [user.uid];
  const clauses = ['s.workspace_id = $1'];

  const search = text(payload.search, 200);
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(s.url ilike $${params.length} or coalesce(s.title, '') ilike $${params.length} or coalesce(s.publisher, '') ilike $${params.length})`);
  }
  const sourceType = text(payload.sourceType, 40);
  if (sourceType && sourceType !== 'all') {
    if (!(EVIDENCE_SOURCE_TYPES as readonly string[]).includes(sourceType)) {
      return fail(400, 'Unsupported source type.', 'invalid_source_type');
    }
    params.push(sourceType);
    clauses.push(`s.source_type = $${params.length}`);
  }
  const entityType = text(payload.entityType, 40);
  if (entityType && entityType !== 'all') {
    const validated = oneOfEntityType(entityType);
    if (!validated) return fail(400, 'Unsupported evidence entity type.', 'invalid_entity_type');
    params.push(validated);
    clauses.push(`exists (select 1 from crm.competitor_evidence_links f
                           where f.workspace_id = s.workspace_id
                             and f.source_id = s.id
                             and f.entity_type = $${params.length})`);
  }

  const limit = Math.min(Math.max(Math.trunc(Number(payload.limit)) || 50, 1), 200);
  params.push(limit);

  const pool = getDbPool();
  const [sources, summary, byType] = await Promise.all([
    pool.query<SourceRow>(
      `select s.id, s.url, s.title, s.source_type, s.publisher, s.notes, s.fetched_at,
              s.created_at, s.updated_at, s.page_changed_at, s.page_error,
              (select count(*) from crm.competitor_evidence_links c
                where c.workspace_id = s.workspace_id and c.source_id = s.id) as citation_count
         from crm.evidence_sources s
        where ${clauses.join(' and ')}
        order by s.created_at desc, s.id desc
        limit $${params.length}`,
      params,
    ),
    pool.query<{ sources: string; links: string; uncited: string }>(
      `select (select count(*) from crm.evidence_sources where workspace_id = $1) as sources,
              (select count(*) from crm.competitor_evidence_links where workspace_id = $1) as links,
              (select count(*) from crm.evidence_sources s
                where s.workspace_id = $1
                  and not exists (select 1 from crm.competitor_evidence_links c
                                   where c.workspace_id = s.workspace_id and c.source_id = s.id)) as uncited`,
      [user.uid],
    ),
    pool.query<{ entity_type: string; count: string }>(
      `select entity_type, count(*) as count
         from crm.competitor_evidence_links
        where workspace_id = $1
        group by entity_type
        order by entity_type`,
      [user.uid],
    ),
  ]);

  const ids = sources.rows.map((row) => row.id);
  const citations = ids.length
    ? await pool.query<CitationRow>(`${citationsSql()}\n             order by entity_type, created_at, id`, [user.uid, ids])
    : { rows: [] as CitationRow[] };

  const bySource = new Map<string, CitationRow[]>();
  for (const citation of citations.rows) {
    const list = bySource.get(citation.source_id) ?? [];
    list.push(citation);
    bySource.set(citation.source_id, list);
  }

  const totals = summary.rows[0];
  return {
    status: 200,
    body: {
      sources: sources.rows.map((row) => toSource(row, bySource.get(row.id) ?? [])),
      summary: {
        sources: Number(totals?.sources ?? 0),
        links: Number(totals?.links ?? 0),
        uncitedSources: Number(totals?.uncited ?? 0),
        byEntityType: Object.fromEntries(byType.rows.map((row) => [row.entity_type, Number(row.count)])),
      },
      limit,
    },
  };
}

/**
 * Record a source, or change one that is already recorded.
 *
 * With an `id` this updates that row and only the fields the request carries, so two people editing
 * different fields of one source cannot overwrite each other. Without one it inserts, and a url the
 * workspace already holds is updated rather than refused: `evidence_sources_ws_url_uidx` makes the
 * url the identity of a source, and a second row for the same page would split its citations.
 */
export async function evidenceSourceSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(payload, key);
  const pool = getDbPool();

  const url = text(payload.url, MAX_URL);
  if (has('url') && !url) return fail(400, 'A source needs a url.', 'url_required');
  if (url && !/^https?:\/\/\S+$/i.test(url)) return fail(400, 'A source url must start with http or https.', 'invalid_url');
  const title = has('title') ? text(payload.title, MAX_TITLE) : '';
  const publisher = has('publisher') ? text(payload.publisher, MAX_PUBLISHER) : '';
  const notes = has('notes') ? text(payload.notes, MAX_NOTES) : '';
  const sourceType = has('sourceType') ? text(payload.sourceType, 40) : '';
  if (sourceType && !(EVIDENCE_SOURCE_TYPES as readonly string[]).includes(sourceType)) {
    return fail(400, 'Unsupported source type.', 'invalid_source_type');
  }
  const fetched = suppliedDate(payload.fetchedAt);
  if (fetched.invalid) return fail(400, 'Fetched at is not a date.', 'invalid_date');

  const actor = user.email ?? user.uid;
  const id = text(payload.id, 80);

  if (id) {
    const values: unknown[] = [id, user.uid];
    const assignments: string[] = [];
    const push = (column: string, value: unknown) => {
      values.push(value);
      assignments.push(`${column} = $${values.length}`);
    };
    if (has('url')) push('url', url);
    if (has('title')) push('title', title || null);
    if (has('publisher')) push('publisher', publisher || null);
    if (has('notes')) push('notes', notes || null);
    if (has('sourceType')) push('source_type', sourceType || null);
    if (has('fetchedAt')) push('fetched_at', fetched.iso);
    if (!assignments.length) return fail(400, 'No source fields were supplied.', 'no_fields');
    const changedFields = assignments.map((assignment) => assignment.split(' = ')[0]);
    // Another address is another page: what the old one showed says nothing about it.
    if (has('url')) {
      for (const column of ['page_figures', 'page_figures_now', 'page_checked_at', 'page_changed_at', 'page_error']) {
        assignments.push(`${column} = case when url = $${values.indexOf(url) + 1} then ${column} end`);
      }
    }
    assignments.push('updated_at = now()');

    const updated = await pool.query<SourceRow>(
      `with updated as (
         update crm.evidence_sources
            set ${assignments.join(', ')}
          where id = $1 and workspace_id = $2
          returning id, url, title, source_type, publisher, notes, fetched_at, created_at, updated_at
       ), logged as (
         insert into crm.audit_logs
           (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
            previous_values, new_values, changed_fields)
         select $${values.length + 1}, $2, 'user', $${values.length + 2}, 'evidence_source_save',
                'evidence_sources', u.id, null,
                jsonb_build_object('url', u.url, 'title', u.title, 'sourceType', u.source_type,
                                   'publisher', u.publisher, 'fetchedAt', u.fetched_at),
                array[${changedFields.map((field) => `'${field}'`).join(', ')}]
           from updated u
         returning id
       )
       select * from updated`,
      [...values, randomUUID(), actor],
    );
    const row = updated.rows[0];
    if (!row) return fail(404, 'No such source.', 'not_found');
    return { status: 200, body: { source: toSource(row, []) } };
  }

  if (!url) return fail(400, 'A source needs a url.', 'url_required');
  const saved = await pool.query<SourceRow>(
    `with written as (
       insert into crm.evidence_sources (id, workspace_id, url, title, source_type, publisher, notes, fetched_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (workspace_id, url) do update
         set title = excluded.title,
             source_type = excluded.source_type,
             publisher = excluded.publisher,
             notes = excluded.notes,
             fetched_at = coalesce(excluded.fetched_at, crm.evidence_sources.fetched_at),
             updated_at = now()
       returning id, url, title, source_type, publisher, notes, fetched_at, created_at, updated_at
     ), logged as (
       insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
          previous_values, new_values, changed_fields)
       select $9, $2, 'user', $10, 'evidence_source_save', 'evidence_sources', w.id, null,
              jsonb_build_object('url', w.url, 'title', w.title, 'sourceType', w.source_type,
                                 'publisher', w.publisher, 'fetchedAt', w.fetched_at),
              array['url', 'title', 'source_type', 'publisher', 'notes', 'fetched_at']
         from written w
       returning id
     )
     select * from written`,
    [randomUUID(), user.uid, url, title || null, sourceType || null, publisher || null, notes || null, fetched.iso, randomUUID(), actor],
  );
  return { status: 200, body: { source: toSource(saved.rows[0], []) } };
}

/**
 * Cite a source against a record.
 *
 * The record has to exist in this workspace and the source has to exist in this workspace; both are
 * checked before the write so a cross-workspace citation is a 400 with a sentence rather than a 500
 * with a constraint name. The link is idempotent - citing the same source for the same record twice
 * returns the citation that already exists and writes no second audit row.
 *
 * `capabilityKey` is the capability flag a service link substantiates (0038). It is refused on the
 * other entity types: a capability is a property of a service, and accepting the field elsewhere
 * would store a key that names nothing.
 */
export async function evidenceLinkSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const sourceId = text(payload.sourceId, 80);
  if (!sourceId) return fail(400, 'Which source?', 'no_source');
  const entityType = oneOfEntityType(payload.entityType);
  if (!entityType) return fail(400, 'Unsupported evidence entity type.', 'invalid_entity_type');
  const entityId = text(payload.entityId, 80);
  if (!entityId) return fail(400, 'Which record does this evidence support?', 'no_entity');
  const capabilityKey = text(payload.capabilityKey, MAX_CAPABILITY_KEY) || null;
  if (capabilityKey && entityType !== 'service') {
    return fail(400, 'A capability key applies to a service, not to a ' + entityType + '.', 'capability_not_applicable');
  }

  const pool = getDbPool();
  const source = await pool.query<{ id: string }>(
    'select id from crm.evidence_sources where id = $1 and workspace_id = $2',
    [sourceId, user.uid],
  );
  if (!source.rows[0]) return fail(400, 'Unknown source.', 'unknown_source');

  const spec = ENTITY_TABLES[entityType];
  const entity = await pool.query<{ '?column?': number }>(
    `select 1 from crm.${spec.table} where id = $1 and workspace_id = $2`,
    [entityId, user.uid],
  );
  if (!entity.rows[0]) return fail(400, `Unknown ${entityType}.`, 'unknown_entity');

  const written = await pool.query<CitationRow>(
    `with written as (
       insert into crm.competitor_evidence_links
         (id, workspace_id, source_id, entity_type, entity_id, capability_key)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (workspace_id, source_id, entity_type, entity_id, coalesce(capability_key, '')) do nothing
       returning id, source_id, entity_type, entity_id, capability_key, created_at
     ), logged as (
       insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
          previous_values, new_values, changed_fields)
       select $7, $2, 'user', $8, 'evidence_link_save', 'competitor_evidence_links', w.id, null,
              jsonb_build_object('sourceId', w.source_id, 'entityType', w.entity_type,
                                 'entityId', w.entity_id, 'capabilityKey', w.capability_key),
              array['source_id', 'entity_type', 'entity_id', 'capability_key']
         from written w
       returning id
     )
     select id, source_id, entity_type, entity_id, capability_key, created_at from written`,
    [randomUUID(), user.uid, sourceId, entityType, entityId, capabilityKey, randomUUID(), user.email ?? user.uid],
  );

  const link = written.rows[0];
  if (link) {
    return {
      status: 200,
      body: {
        link: {
          id: link.id,
          sourceId: link.source_id,
          entityType: link.entity_type,
          entityId: link.entity_id,
          capabilityKey: link.capability_key,
          createdAt: link.created_at,
        },
        alreadyLinked: false,
      },
    };
  }

  const existing = await pool.query<CitationRow>(
    `select id, source_id, entity_type, entity_id, capability_key, created_at
       from crm.competitor_evidence_links
      where workspace_id = $1 and source_id = $2 and entity_type = $3 and entity_id = $4
        and coalesce(capability_key, '') = coalesce($5, '')`,
    [user.uid, sourceId, entityType, entityId, capabilityKey],
  );
  const row = existing.rows[0];
  if (!row) return fail(409, 'The citation changed while it was being written.', 'conflict');
  return {
    status: 200,
    body: {
      link: {
        id: row.id,
        sourceId: row.source_id,
        entityType: row.entity_type,
        entityId: row.entity_id,
        capabilityKey: row.capability_key,
        createdAt: row.created_at,
      },
      alreadyLinked: true,
    },
  };
}

/**
 * Withdraw a citation.
 *
 * The source and the record both stay: a citation is the claim that a page supports a record, and
 * withdrawing it removes the claim, not the evidence. The audit row carries the citation it removed,
 * in the shape the generic delete in api/_lib/db.ts uses, because the row is gone by the time anyone
 * asks what it said.
 */
export async function evidenceLinkDelete(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which citation?', 'no_id');
  const removed = await getDbPool().query<{ id: string }>(
    `with removed as (
       delete from crm.competitor_evidence_links
        where id = $1 and workspace_id = $2
        returning id, source_id, entity_type, entity_id, capability_key
     ), logged as (
       insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
          previous_values, new_values, changed_fields)
       select $3, $2, 'user', $4, 'evidence_link_delete', 'competitor_evidence_links', r.id,
              jsonb_build_object('sourceId', r.source_id, 'entityType', r.entity_type,
                                 'entityId', r.entity_id, 'capabilityKey', r.capability_key),
              null,
              array['source_id', 'entity_type', 'entity_id', 'capability_key']
         from removed r
       returning id
     )
     select id from removed`,
    [id, user.uid, randomUUID(), user.email ?? user.uid],
  );
  const row = removed.rows[0];
  if (!row) return fail(404, 'No such citation.', 'not_found');
  return { status: 200, body: { deleted: row.id } };
}
