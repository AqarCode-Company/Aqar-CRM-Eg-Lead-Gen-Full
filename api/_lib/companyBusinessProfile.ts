import { z } from 'zod';
import { BUSINESS_MODELS, BUSINESS_SIZES, EMPTY_BUSINESS_PROFILE, type BusinessProfile } from '@aqar/contracts/business-profile';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

const line = z.string().trim().max(500);
const lines = z.array(line.min(1)).max(30);
const amount = z.number().finite().nonnegative().max(1_000_000_000).nullable();
const profileInput = z.object({
  version: z.number().int().nonnegative().max(2_000_000_000),
  model: z.enum(BUSINESS_MODELS), size: z.enum(BUSINESS_SIZES),
  category: line, audience: line, geographicMarkets: lines,
  primaryLanguage: line, additionalLanguages: lines, goals: lines,
  digitalPresence: line, integrations: lines, expectedUsage: line,
  functionality: lines, growth: line, budgetMin: amount, budgetMax: amount,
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

export async function companyBusinessProfileGet(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = companyId(body);
  if (!id) return invalid();
  const result = await getDbPool().query<{ business_profile: BusinessProfile | null }>(
    'select business_profile from crm.companies where workspace_id = $1 and id = $2 and not is_deleted',
    [user.uid, id],
  );
  return result.rows[0] ? { status: 200, body: { profile: result.rows[0].business_profile ?? EMPTY_BUSINESS_PROFILE } } : missing();
}

export async function companyBusinessProfileSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = companyId(body);
  const input = profileInput.safeParse(body && typeof body === 'object' ? (body as Record<string, unknown>).profile : null);
  if (!id || !input.success) return invalid();
  const refusal = await assertWritableWorkspace(user.uid);
  if (refusal) return refusal;
  const profile = { ...input.data, version: input.data.version + 1 };
  const result = await getDbPool().query(
    `update crm.companies set business_profile = $3::jsonb, updated_at = now()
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
