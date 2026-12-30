import { z } from 'zod';
import { BUSINESS_MODELS, BUSINESS_SIZES, HOSPITALITY_PROPERTY_TYPES, EMPTY_BUSINESS_PROFILE, type BusinessProfile, type BusinessSystem } from '../../packages/contracts/src/business-profile.js';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

const line = z.string().trim().max(500);
const lines = z.array(line.min(1)).max(30);
const amount = z.number().finite().nonnegative().max(1_000_000_000).nullable();
const count = z.number().int().nonnegative().max(1_000_000).nullable();
const hospitalityDiscovery = z.object({
  propertyType: z.union([z.literal(''), z.enum(HOSPITALITY_PROPERTY_TYPES)]),
  rooms: count, properties: count, outlets: count, employees: count,
  operatingModel: line, seasonality: line, currentSystems: line, operationalProblems: line,
  decisionMaker: line, constraints: line,
}).strict();
const profileInput = z.object({
  version: z.number().int().nonnegative().max(2_000_000_000),
  model: z.enum(BUSINESS_MODELS), size: z.enum(BUSINESS_SIZES),
  category: line, audience: line, geographicMarkets: lines,
  primaryLanguage: line, additionalLanguages: lines, goals: lines,
  digitalPresence: line, integrations: lines, expectedUsage: line,
  functionality: lines, growth: line, budgetMin: amount, budgetMax: amount,
  requirementLinks: z.array(z.object({ requirement: line.min(1), systemId: z.string().min(1).max(200) }).strict()).max(60).default([]),
  hospitalityDiscovery: hospitalityDiscovery.nullable().optional(),
  currency: z.string().trim().regex(/^([A-Z]{3})?$/), timeline: line, specialRequirements: line,
}).strict().refine(p => p.budgetMin === null || p.budgetMax === null || p.budgetMin <= p.budgetMax,
  { message: 'Budget minimum exceeds maximum.' })
  .refine(p => (p.budgetMin === null && p.budgetMax === null) || !!p.currency,
    { message: 'A budget requires a currency.' });

function companyId(body: unknown): string {
  const id = body && typeof body === 'object' ? (body as Record<string, unknown>).companyId : null;
  return typeof id === 'string' && id.length <= 200 ? id.trim() : '';
}
const invalid = (): DbApiResult => ({ status: 400, body: { code: 'invalid_profile', error: 'Check the company and business profile fields.' } });
const missing = (): DbApiResult => ({ status: 404, body: { code: 'not_found', error: 'This company was not found.' } });

/** The same market hierarchy used for client pains determines available systems. */
async function companySystems(workspace: string, id: string): Promise<BusinessSystem[] | null> {
  const result = await getDbPool().query<{
    company_id: string; system_id: string | null; name_ar: string; name_en: string;
    stance: BusinessSystem['stance']; plan_id: string | null; addon_id: string | null;
    service_ar: string | null; service_en: string | null; price: number | null;
  }>(`select c.id as company_id, s.id as system_id, s.name_ar, s.name_en, s.stance, s.plan_id, s.addon_id,
            coalesce(p.name_ar, a.name_ar) as service_ar, coalesce(p.name_en, a.name_en) as service_en,
            coalesce(p.price_egp, a.price_egp) as price
       from crm.companies c
       join crm.sectors held on held.workspace_id = c.workspace_id and held.id = c.sector_id
       left join crm.sectors parent on parent.workspace_id = held.workspace_id and parent.id = held.parent_id
       left join crm.market_systems s on s.workspace_id = c.workspace_id and s.is_active
         and s.sector_id in (held.id, held.parent_id, parent.parent_id)
       left join crm.website_pricing_plans p on p.id = s.plan_id
       left join crm.website_pricing_addons a on a.id = s.addon_id
      where c.workspace_id = $1 and c.id = $2 and not c.is_deleted
      order by s.position, s.name_en, s.id`, [workspace, id]);
  if (!result.rows.length) return null;
  return result.rows.flatMap(row => row.system_id ? [{
    id: row.system_id, nameAr: row.name_ar, nameEn: row.name_en, stance: row.stance,
    service: (row.plan_id || row.addon_id) && row.service_ar && row.service_en ? {
      kind: row.plan_id ? 'plan' as const : 'addon' as const, id: (row.plan_id ?? row.addon_id)!,
      nameAr: row.service_ar, nameEn: row.service_en, priceEgp: row.price === null ? null : Number(row.price),
    } : null,
  }] : []);
}

export async function companyBusinessCoverage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = companyId(body);
  if (!id) return invalid();
  const [profile, systems] = await Promise.all([
    companyBusinessProfileGet(user, { companyId: id }), companySystems(user.uid, id),
  ]);
  if (profile.status !== 200 || !systems) return missing();
  const saved = (profile.body as { profile: BusinessProfile }).profile;
  return { status: 200, body: {
    requirements: [...new Set([...saved.functionality, ...saved.integrations])],
    links: saved.requirementLinks ?? [], systems,
  } };
}

export async function companyBusinessProfileGet(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = companyId(body);
  if (!id) return invalid();
  const result = await getDbPool().query<{ business_profile: BusinessProfile | null }>(
    'select business_profile from crm.companies where workspace_id = $1 and id = $2 and not is_deleted',
    [user.uid, id],
  );
  return result.rows[0] ? { status: 200, body: { profile: { ...EMPTY_BUSINESS_PROFILE, ...result.rows[0].business_profile } } } : missing();
}

export async function companyBusinessProfileSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = companyId(body);
  const input = profileInput.safeParse(body && typeof body === 'object' ? (body as Record<string, unknown>).profile : null);
  if (!id || !input.success) return invalid();
  const refusal = await assertWritableWorkspace(user.uid);
  if (refusal) return refusal;
  const requirements = new Set([...input.data.functionality, ...input.data.integrations]);
  const links = input.data.requirementLinks;
  if (new Set(links.map(link => link.requirement)).size !== links.length ||
      links.some(link => !requirements.has(link.requirement))) return invalid();
  if (links.length) {
    const systems = await companySystems(user.uid, id);
    if (!systems) return missing();
    const available = new Set(systems.map(system => system.id));
    if (links.some(link => !available.has(link.systemId))) return invalid();
  }
  const profile = { ...input.data, version: input.data.version + 1 };
  const result = await getDbPool().query(
    `update crm.companies set business_profile = case
         when $3::jsonb ? 'hospitalityDiscovery' then
           case when $3::jsonb->'hospitalityDiscovery' = 'null'::jsonb
             then $3::jsonb - 'hospitalityDiscovery' else $3::jsonb end
         when business_profile ? 'hospitalityDiscovery'
           then $3::jsonb || jsonb_build_object('hospitalityDiscovery', business_profile->'hospitalityDiscovery')
         else $3::jsonb end, updated_at = now()
       where workspace_id = $1 and id = $2 and not is_deleted
         and coalesce((business_profile->>'version')::int, 0) = $4
       returning business_profile`,
    [user.uid, id, JSON.stringify(profile), input.data.version],
  );
  if (result.rows[0]) return { status: 200, body: { profile: result.rows[0].business_profile } };
  const current = await companyBusinessProfileGet(user, { companyId: id });
  return current.status === 404 ? current : {
    status: 409, body: { code: 'profile_changed', error: 'This profile changed. Reload before saving.' },
  };
}
