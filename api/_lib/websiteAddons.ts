import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import type { EditableWebsiteAddon, WebsiteAddon, WebsiteAddonFields, WebsiteAddonRules } from '../../packages/contracts/src/website-pricing.js';
import { addonUnitSuffix } from '../../packages/contracts/src/website-pricing.js';
import type { AuthUser, DbApiResult } from './db.js';
import { canManageWebsitePricing } from './websitePricing.js';

type Row = Omit<EditableWebsiteAddon, 'unitSuffixAr' | 'unitSuffixEn'>;
const fields = `id, unit, name_en as "nameEn", name_ar as "nameAr", price_egp as "priceEgp",
  floor_egp as "floorEgp", high_egp as "highEgp", includes_en as "includesEn", includes_ar as "includesAr", version`;
const label = <T extends Row>(row: T) => ({ ...row, unitSuffixEn: addonUnitSuffix(row.unit, 'en'), unitSuffixAr: addonUnitSuffix(row.unit, 'ar') });
const id = z.string().regex(/^addon:[a-z0-9-]{1,70}$/);
const version = z.number().int().min(1).max(2147483647);
const list = z.array(z.string().trim().min(1).max(500).refine((item) => !/[\r\n]/.test(item))).max(20);
const name = z.string().trim().min(1).max(120);
const ruleIds = z.array(id).max(100).refine(values => new Set(values).size === values.length);
const edit = z.strictObject({ id, version, nameEn: name, nameAr: name, priceEgp: z.number().int().min(1).max(100000000).nullable(), includesEn: list, includesAr: list,
  requiresIds: ruleIds.optional(), excludesIds: ruleIds.optional() });
const history = z.strictObject({ id, beforeVersion: version.optional() });
const ordered = (pool: Pool) => pool.query<Row>(`select ${fields} from crm.website_pricing_addons order by (id <> 'addon:social-monthly'), id`);
const fail = (status: number, code: string): DbApiResult => ({ status, body: { code } });

const emptyRules = (): WebsiteAddonRules => ({ requiresIds: [], excludesIds: [] });
async function rulesFor(db: Pool | PoolClient): Promise<Map<string, WebsiteAddonRules>> {
  const { rows } = await db.query<{ addon_id: string; related_addon_id: string; rule_kind: 'requires' | 'excludes' }>(
    'select addon_id, related_addon_id, rule_kind from crm.website_addon_selection_rules order by addon_id, related_addon_id',
  );
  const rules = new Map<string, WebsiteAddonRules>();
  for (const row of rows) {
    const entry = rules.get(row.addon_id) ?? emptyRules();
    entry[row.rule_kind === 'requires' ? 'requiresIds' : 'excludesIds'].push(row.related_addon_id);
    rules.set(row.addon_id, entry);
  }
  return rules;
}
async function catalogRows(pool: Pool) {
  const [result, rules] = await Promise.all([ordered(pool), rulesFor(pool)]);
  return result.rows.map(row => label({ ...row, ...(rules.get(row.id) ?? emptyRules()) }));
}

export async function listWebsiteAddons(pool: Pool): Promise<WebsiteAddon[]> {
  return (await catalogRows(pool)).map(({ version: _version, floorEgp: _floor, highEgp: _high, ...addon }) => addon);
}

export async function websiteAddonsAdmin(pool: () => Pool, auth: AuthUser, tokenId: string | null, action: 'read' | 'save' | 'history', payload: unknown): Promise<DbApiResult> {
  if (!canManageWebsitePricing(auth, tokenId)) return fail(403, 'forbidden');
  if (action === 'read') return { status: 200, body: { addons: await catalogRows(pool()) } };
  if (action === 'history') {
    const parsed = history.safeParse(payload);
    if (!parsed.success) return fail(400, 'invalid');
    const { rows } = await pool().query<{ version: number }>(`select version, actor_uid as "actorUid", actor_email as "actorEmail",
      changed_at as "changedAt", before_values as "before", after_values as "after" from crm.website_pricing_addon_history
      where addon_id=$1 and ($2::integer is null or version < $2) order by version desc limit 21`, [parsed.data.id, parsed.data.beforeVersion ?? null]);
    return { status: 200, body: { changes: rows.slice(0, 20), nextBeforeVersion: rows.length === 21 ? rows[19].version : null } };
  }
  const parsed = edit.safeParse(payload);
  if (!parsed.success) return fail(400, 'invalid');
  const { id: addonId, version: expected, requiresIds, excludesIds, ...values } = parsed.data;
  const client = await pool().connect();
  try {
    await client.query('begin');
    const current = (await client.query<Row>(`select ${fields} from crm.website_pricing_addons where id=$1 for no key update`, [addonId])).rows[0];
    if (!current || current.version !== expected) {
      await client.query('rollback');
      return fail(409, 'conflict');
    }
    if (values.priceEgp !== null && current.floorEgp !== null && values.priceEgp < current.floorEgp) {
      await client.query('rollback');
      return fail(400, 'below_floor');
    }
    const { nameEn, nameAr, priceEgp, includesEn, includesAr } = current;
    const oldRules = (await rulesFor(client)).get(addonId) ?? emptyRules();
    const nextRules = {
      requiresIds: [...(requiresIds ?? oldRules.requiresIds)].sort(),
      excludesIds: [...(excludesIds ?? oldRules.excludesIds)].sort(),
    };
    const related = [...nextRules.requiresIds, ...nextRules.excludesIds];
    const valid = new Set((await client.query<{ id: string }>('select id from crm.website_pricing_addons where id = any($1::text[])', [related])).rows.map(row => row.id));
    if (related.some(id => id === addonId || !valid.has(id)) || new Set(related).size !== related.length) {
      await client.query('rollback');
      return fail(400, 'invalid_rules');
    }
    const before: WebsiteAddonFields & WebsiteAddonRules = { nameEn, nameAr, priceEgp, includesEn, includesAr, ...oldRules };
    const after = { ...values, ...nextRules };
    if (JSON.stringify(after) === JSON.stringify(before)) {
      await client.query('commit');
      return { status: 200, body: { addon: label({ ...current, ...oldRules }), changed: false } };
    }
    const { rows: [saved] } = await client.query<Row>(`update crm.website_pricing_addons set
       name_en=$2, name_ar=$3, price_egp=$4, includes_en=$5, includes_ar=$6, version=version+1
       where id=$1 returning ${fields}`, [addonId, after.nameEn, after.nameAr, after.priceEgp, after.includesEn, after.includesAr]);
    await client.query('delete from crm.website_addon_selection_rules where addon_id=$1', [addonId]);
    for (const [kind, ids] of [['requires', nextRules.requiresIds], ['excludes', nextRules.excludesIds]] as const) {
      for (const relatedId of ids) await client.query(
        'insert into crm.website_addon_selection_rules (addon_id, related_addon_id, rule_kind) values ($1,$2,$3)',
        [addonId, relatedId, kind],
      );
    }
    await client.query(`insert into crm.website_pricing_addon_history
       (addon_id,version,actor_uid,actor_email,before_values,after_values) values ($1,$2,$3,$4,$5,$6)`,
    [addonId, saved.version, auth.uid, auth.email, before, after]);
    await client.query('commit');
    return { status: 200, body: { addon: label({ ...saved, ...nextRules }), changed: true } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
