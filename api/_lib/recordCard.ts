/**
 * The summary behind a proposal, delivery project, competitor or idea name shown outside its own
 * screen: what a reader needs before deciding to open the record (BR-63).
 *
 * `company-card` is the same read for a client. This one writes nothing and stores nothing, and
 * every row is read inside the caller's workspace, so an id from another workspace is "not found".
 */
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';

export const RECORD_KINDS = ['proposal', 'project', 'competitor', 'idea'] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

/** One fact on the card. A number is a count or an amount in Egyptian pounds; a date is `YYYY-MM-DD`. */
export type RecordFact = { field: string; value: string | number; type: 'text' | 'money' | 'count' | 'date' };

export interface RecordCard {
  kind: RecordKind;
  id: string;
  name: string;
  /** A status code the screen names in the reader's language, such as `issued` or `in_progress`. */
  status: string | null;
  facts: RecordFact[];
}

const fail = (status: number, code: string, error: string): DbApiResult => ({ status, body: { code, error } });

const SQL: Record<RecordKind, string> = {
  proposal: `
    select p.id, coalesce(p.reference, p.client_name) as name, p.status,
           p.reference, p.client_name as client, p.total_egp as total,
           p.issued_at::date::text as issued_on,
           case when p.issued_at is not null then (p.issued_at::date + p.validity_days)::text end as valid_until,
           coalesce(pk.name_ar, pk.name_en) as package
      from crm.commercial_proposals p
      left join crm.price_packages pk on pk.workspace_id = p.workspace_id and pk.id = p.package_id
     where p.workspace_id = $1 and p.id = $2`,
  project: `
    select p.id, p.name, p.status, p.client_name as client, nullif(p.health, 'unknown') as health, p.due_at::date::text as due_on,
           (select count(*)::int from crm.delivery_milestones m
             where m.workspace_id = p.workspace_id and m.project_id = p.id) as milestones,
           (select count(*)::int from crm.delivery_deliverables d
             where d.workspace_id = p.workspace_id and d.project_id = p.id) as deliverables
      from crm.delivery_projects p
     where p.workspace_id = $1 and p.id = $2`,
  competitor: `
    select c.id, coalesce(nullif(btrim(c.name_ar), ''), c.name_en, c.display_name) as name, c.status,
           nullif(btrim(c.positioning), '') as positioning, nullif(btrim(c.city), '') as city,
           (select count(*)::int from crm.competitor_pricing_observations o
             where o.workspace_id = c.workspace_id and o.competitor_id = c.id) as prices,
           (select min(o.amount_min) from crm.competitor_pricing_observations o
             where o.workspace_id = c.workspace_id and o.competitor_id = c.id
               and o.price_unit = 'one_time' and o.currency = 'EGP' and o.amount_min > 0) as lowest_one_time,
           (select max(o.observed_at)::date::text from crm.competitor_pricing_observations o
             where o.workspace_id = c.workspace_id and o.competitor_id = c.id) as last_price_on
      from crm.competitors c
     where c.workspace_id = $1 and c.id = $2 and c.is_deleted = false`,
  idea: `
    select i.id, i.title as name, i.status, i.priority,
           coalesce(s.name_ar, s.name_en) as market,
           coalesce(nullif(btrim(coalesce(co.name_ar, '')), ''), co.name_en) as client,
           (select count(*)::int from crm.research_projects r
             where r.workspace_id = i.workspace_id and r.idea_id = i.id) as research
      from crm.ideas i
      left join crm.sectors s on s.workspace_id = i.workspace_id and s.id = i.sector_id
      left join crm.companies co on co.workspace_id = i.workspace_id and co.id = i.company_id and co.is_deleted = false
     where i.workspace_id = $1 and i.id = $2`,
};

/** The facts of each kind, in the order the card lists them. A field left empty is not shown. */
const FACTS: Record<RecordKind, [string, RecordFact['type']][]> = {
  proposal: [['reference', 'text'], ['client', 'text'], ['package', 'text'], ['total', 'money'], ['issued_on', 'date'], ['valid_until', 'date']],
  project: [['client', 'text'], ['health', 'text'], ['milestones', 'count'], ['deliverables', 'count'], ['due_on', 'date']],
  competitor: [['positioning', 'text'], ['city', 'text'], ['prices', 'count'], ['lowest_one_time', 'money'], ['last_price_on', 'date']],
  idea: [['market', 'text'], ['client', 'text'], ['priority', 'count'], ['research', 'count']],
};

export async function recordCard(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const kind = payload.kind;
  const id = typeof payload.id === 'string' ? payload.id.slice(0, 200) : '';
  if (typeof kind !== 'string' || !(RECORD_KINDS as readonly string[]).includes(kind)) {
    return fail(400, 'bad_kind', 'Which kind of record?');
  }
  if (!id) return fail(400, 'no_id', 'Which record?');
  const rows = await getDbPool().query<Record<string, unknown>>(SQL[kind as RecordKind], [user.uid, id]);
  const row = rows.rows[0];
  if (!row) return fail(404, 'not_found', 'This record is no longer there.');
  const facts: RecordFact[] = [];
  for (const [field, type] of FACTS[kind as RecordKind]) {
    const value = row[field];
    if (value === null || value === undefined || value === '' || (type === 'count' && Number(value) === 0)) continue;
    facts.push({ field, type, value: type === 'money' || type === 'count' ? Number(value) : String(value) });
  }
  const card: RecordCard = {
    kind: kind as RecordKind,
    id: String(row.id),
    name: String(row.name ?? id),
    status: row.status ? String(row.status) : null,
    facts,
  };
  return { status: 200, body: { card } };
}
