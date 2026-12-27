/**
 * The client summary behind a client's name: what a reader needs before deciding to open the record.
 *
 * Every application shows client names, and only CRM & Sales owns the record, so this is one read in
 * one shape for all of them. It writes nothing and stores nothing.
 */
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';

export async function companyCard(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>).companyId : null;
  const companyId = typeof raw === 'string' ? raw.slice(0, 200) : '';
  if (!companyId) return { status: 400, body: { code: 'no_company', error: 'Which company?' } };
  const rows = await getDbPool().query(
    `select c.id, coalesce(nullif(btrim(coalesce(c.name_ar, '')), ''), c.name_en, c.id) as name,
            sector.name_ar as "marketAr", sector.name_en as "marketEn",
            coalesce(region.name_ar, country.name_ar) as "placeAr", coalesce(region.name_en, country.name_en) as "placeEn",
            stage.name_ar as "stageAr", stage.name_en as "stageEn",
            nullif(btrim(c.website_status), '') as "websiteStatus",
            coalesce(nullif(btrim(c.phone), ''), nullif(btrim(contact.phone), '')) as phone, contact.full_name as "contactName",
            c.last_contact_at as "lastContactAt",
            nullif(btrim(c.next_action), '') as "nextAction", c.next_action_due_at as "nextActionDueAt",
            (select count(*)::int from crm.opportunities o
              where o.workspace_id = c.workspace_id and o.company_id = c.id and o.status = 'open' and not o.is_deleted) as "openDeals"
       from crm.companies c
       left join crm.sectors sector on sector.workspace_id = c.workspace_id and sector.id = c.sector_id
       left join crm.countries country on country.workspace_id = c.workspace_id and country.id = c.country_id
       left join crm.regions region
         on region.workspace_id = c.workspace_id and region.id = coalesce(c.area_id, c.city_id, c.governorate_id)
       left join lateral (
         select s.name_ar, s.name_en from crm.pipeline_stages s
          where s.workspace_id = c.workspace_id and s.code = coalesce(c.current_stage_code, 'new')
          order by s.sector_id = c.sector_id desc, s.id limit 1) stage on true
       left join lateral (
         select p.full_name, p.phone from crm.contacts p
          where p.workspace_id = c.workspace_id and p.company_id = c.id and not p.is_deleted
          order by p.is_primary desc, p.created_at, p.id limit 1) contact on true
      where c.workspace_id = $1 and c.id = $2 and c.is_deleted = false`,
    [user.uid, companyId],
  );
  if (!rows.rowCount) return { status: 404, body: { code: 'not_found', error: 'This client is no longer there.' } };
  return { status: 200, body: { company: rows.rows[0] } };
}
