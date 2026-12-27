/**
 * Proposal templates: the choices of an offer the workspace makes often.
 *
 * A template holds a tier, add-ons, extra pages and a language, and never a price: the proposal it
 * starts is priced from the list published that day and checked by the save like any other. An item
 * that has since left the price list stays on the template and is reported by the screen.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

type Row = { id: string; name: string; tier_id: string; addon_ids: string[]; extra_pages: number; language: 'ar' | 'en'; updated_at: Date };

const COLUMNS = 'id, name, tier_id, addon_ids, extra_pages, language, updated_at';
const fail = (status: number, error: string, code: string): DbApiResult => ({ status, body: { error, code } });
const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const toTemplate = (row: Row) => ({
  id: row.id, name: row.name, tierId: row.tier_id, addonIds: row.addon_ids, extraPages: row.extra_pages,
  language: row.language, updatedAt: row.updated_at.toISOString(),
});

export async function commercialTemplates(user: AuthUser): Promise<DbApiResult> {
  const { rows } = await getDbPool().query<Row>(
    `select ${COLUMNS} from crm.commercial_proposal_templates where workspace_id = $1 order by lower(btrim(name)) limit 200`,
    [user.uid],
  );
  return { status: 200, body: { templates: rows.map(toTemplate) } };
}

/** Saves the choices under a name. The same name again replaces them, which is how one is edited. */
export async function commercialTemplateSave(user: AuthUser, payload: Record<string, unknown>): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const name = text(payload.name, 120);
  if (!name) return fail(400, 'Name the template.', 'name_required');
  const tierId = text(payload.tierId, 80);
  const addonIds = [...new Set(Array.isArray(payload.addonIds) ? payload.addonIds.map((entry) => text(entry, 120)).filter(Boolean) : [])];
  const extraPages = Number(payload.extraPages ?? 0);
  if (!Number.isInteger(extraPages) || extraPages < 0 || extraPages > 200) return fail(400, 'Extra pages go from 0 to 200.', 'bad_pages');
  const pool = getDbPool();
  const known = await pool.query<{ tier: boolean; addons: number }>(
    `select exists (select 1 from crm.website_pricing_plans where id = $1) as tier,
            (select count(*)::int from crm.website_pricing_addons where id = any($2::text[])) as addons`,
    [tierId, addonIds],
  );
  if (!known.rows[0]?.tier) return fail(400, 'That tier is not on the published price list.', 'bad_tier');
  if (known.rows[0].addons !== addonIds.length) return fail(400, 'An add-on is not on the published price list.', 'bad_addon');
  const { rows } = await pool.query<Row>(
    `insert into crm.commercial_proposal_templates
       (id, workspace_id, name, tier_id, addon_ids, extra_pages, language, created_by_uid)
     values ($1, $2, $3, $4, $5::text[], $6, $7, $2)
     on conflict (workspace_id, lower(btrim(name))) do update set
       name = excluded.name, tier_id = excluded.tier_id, addon_ids = excluded.addon_ids,
       extra_pages = excluded.extra_pages, language = excluded.language, updated_at = now()
     returning ${COLUMNS}`,
    [randomUUID(), user.uid, name, tierId, addonIds, extraPages, payload.language === 'en' ? 'en' : 'ar'],
  );
  return { status: 200, body: { template: toTemplate(rows[0]) } };
}

export async function commercialTemplateDelete(user: AuthUser, payload: Record<string, unknown>): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const deleted = await getDbPool().query(
    'delete from crm.commercial_proposal_templates where id = $1 and workspace_id = $2',
    [text(payload.id, 80), user.uid],
  );
  return deleted.rowCount ? { status: 200, body: { ok: true } } : fail(404, 'No such template.', 'not_found');
}
