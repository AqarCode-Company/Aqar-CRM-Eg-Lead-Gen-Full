import type { Pool } from 'pg';
import { z } from 'zod';
import { websitePlanIds, type EditableWebsitePlan, type WebsitePlan, type WebsitePlanFields, type WebsitePricingChange } from '../../packages/contracts/src/website-pricing.js';
import type { AuthUser, DbApiResult } from './db.js';

const selectFields = `id, name_en as "nameEn", name_ar as "nameAr", price_egp as "priceEgp",
  delivery_days as "deliveryDays", includes_en as "includesEn", includes_ar as "includesAr"`;
const selectAll = `select ${selectFields}, version from crm.website_pricing_plans
  order by array_position(array['design', 'start', 'dashboard', 'store'], id)`;
const includes = z.array(z.string().trim().min(1).max(260).refine((item) => !/[\r\n]/.test(item))).min(1).max(12);
const editSchema = z.strictObject({
  id: z.enum(websitePlanIds),
  version: z.number().int().min(1).max(2147483647),
  nameEn: z.string().trim().min(1).max(120),
  nameAr: z.string().trim().min(1).max(120),
  priceEgp: z.number().int().min(1).max(100000000),
  deliveryDays: z.number().int().min(1).max(365),
  includesEn: includes,
  includesAr: includes,
});
const historySchema = z.strictObject({
  id: z.enum(websitePlanIds),
  beforeVersion: z.number().int().min(2).max(2147483647).optional(),
});
const fields = ['nameEn', 'nameAr', 'priceEgp', 'deliveryDays', 'includesEn', 'includesAr'] as const;

export function canManageWebsitePricing(auth: AuthUser, tokenId: string | null): boolean {
  if (tokenId !== null || !auth.emailVerified) return false;
  const admins = (process.env.PRICING_ADMIN_UIDS ?? '').split(',').map((uid) => uid.trim()).filter(Boolean);
  return admins.includes(auth.uid);
}

function failure(status: number, code: string, error: string): DbApiResult {
  return { status, body: { code, error } };
}

export async function publicWebsitePricing(pool: Pool): Promise<DbApiResult> {
  const { rows } = await pool.query<EditableWebsitePlan>(selectAll);
  if (rows.length !== websitePlanIds.length) return failure(503, 'unavailable', 'Website pricing is temporarily unavailable.');
  const plans: WebsitePlan[] = rows.map(({ version: _version, ...plan }) => plan);
  return { status: 200, body: { version: 1, plans } };
}

export async function websitePricingAdmin(
  pool: () => Pool,
  auth: AuthUser,
  tokenId: string | null,
  action: 'access' | 'read' | 'save' | 'history',
  payload: unknown,
): Promise<DbApiResult> {
  const permitted = canManageWebsitePricing(auth, tokenId);
  if (action === 'access') return { status: 200, body: { permitted } };
  if (!permitted) return failure(403, 'forbidden', 'Only designated pricing admins can manage website pricing.');

  if (action === 'read') {
    const { rows: plans } = await pool().query<EditableWebsitePlan>(selectAll);
    if (plans.length !== websitePlanIds.length) return failure(503, 'unavailable', 'Website pricing is temporarily unavailable.');
    return { status: 200, body: { plans } };
  }
  if (action === 'history') {
    const parsed = historySchema.safeParse(payload);
    if (!parsed.success) return failure(400, 'invalid', 'Invalid history request.');
    const { id, beforeVersion } = parsed.data;
    const { rows } = await pool().query<WebsitePricingChange>(`select version, actor_uid as "actorUid",
       actor_email as "actorEmail", changed_at as "changedAt", before_values as "before", after_values as "after"
       from crm.website_pricing_history where plan_id = $1 and ($2::integer is null or version < $2)
       order by version desc limit 21`, [id, beforeVersion ?? null]);
    const changes = rows.slice(0, 20);
    return { status: 200, body: { changes, nextBeforeVersion: rows.length > 20 ? changes.at(-1)?.version : null } };
  }

  const parsed = editSchema.safeParse(payload);
  if (!parsed.success) return failure(400, 'invalid', 'Check both names, the EGP price, business days and included items.');
  const { id, version, ...after } = parsed.data;
  const connection = await pool().connect();
  try {
    await connection.query('begin');
    const current = (await connection.query<EditableWebsitePlan>(
      `select ${selectFields}, version from crm.website_pricing_plans where id = $1 for update`, [id],
    )).rows[0];
    if (!current || current.version !== version) {
      await connection.query('rollback');
      return failure(409, 'conflict', 'This plan changed since you opened it. Reload before saving.');
    }
    const { id: _id, version: _version, ...before } = current;
    if (fields.every((field) => JSON.stringify(before[field]) === JSON.stringify(after[field]))) {
      await connection.query('commit');
      return { status: 200, body: { plan: current, changed: false } };
    }
    const { rows: [plan] } = await connection.query<EditableWebsitePlan>(
      `update crm.website_pricing_plans set name_en=$2, name_ar=$3, price_egp=$4, delivery_days=$5,
        includes_en=$6, includes_ar=$7, version=version+1 where id=$1 returning ${selectFields}, version`,
      [id, ...fields.map((field) => after[field])],
    );
    await connection.query(`insert into crm.website_pricing_history
      (plan_id, version, actor_uid, actor_email, before_values, after_values) values ($1,$2,$3,$4,$5,$6)`,
    [id, plan.version, auth.uid, auth.email, before satisfies WebsitePlanFields, after]);
    await connection.query('commit');
    return { status: 200, body: { plan, changed: true } };
  } catch (error) {
    await connection.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    connection.release();
  }
}
