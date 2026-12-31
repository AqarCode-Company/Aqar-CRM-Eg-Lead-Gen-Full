import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDbPool, getDbPool, type AuthUser } from '../../api/_lib/db.js';
import { deliveryProjectGet, deliveryProjectsPage } from '../../api/_lib/delivery.js';

/**
 * The delivery project list and detail carry the company and the opportunity a project is linked
 * from `crm.companies` and `crm.opportunities` in the same workspace (`0046` adds both links as
 * workspace-qualified foreign keys, so a project cannot name a row from another tenant).
 *
 * `delivery.sql.test.ts` records the statement and maps a fabricated row: it proves the query text
 * and the mapper, not the joins. This runs them against PostgreSQL, where the columns, the
 * constraints and the shape of the result are the real ones.
 */
const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);
if (databaseUrl) process.env.DATABASE_URL = databaseUrl;

const user = (uid: string): AuthUser => ({ uid, email: `${uid}@example.test`, emailVerified: true });

integration('the delivery project list joins its company and opportunity links', () => {
  const run = randomUUID().slice(0, 8);
  const workspaceId = `delivery-links-${run}`;
  const otherWorkspaceId = `delivery-links-other-${run}`;
  const companyId = `company-${run}`;
  const arabicCompanyId = `company-ar-${run}`;
  const opportunityId = `opportunity-${run}`;
  const projectId = `project-${run}`;
  const arabicProjectId = `project-ar-${run}`;
  const unlinkedProjectId = `project-unlinked-${run}`;
  let pool: ReturnType<typeof getDbPool> | undefined;

  beforeAll(async () => {
    pool = getDbPool();
    await pool.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceId]);
    await pool.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [otherWorkspaceId]);
    // Both names are returned so each locale can render the matching company name.
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_en, sector_id, country_id)
       values ($1, $2, $3, 'sector-real-estate', 'country-eg')`,
      [companyId, workspaceId, 'Dahab Hostel'],
    );
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_ar, name_en, sector_id, country_id)
       values ($1, $2, $3, $4, 'sector-real-estate', 'country-eg')`,
      [arabicCompanyId, workspaceId, 'فندق دهب', 'Dahab Hostel'],
    );
    await pool.query(
      `insert into crm.opportunities (id, workspace_id, company_id, sector_id, title, stage_code)
       values ($1, $2, $3, 'sector-real-estate', $4, 'new')`,
      [opportunityId, workspaceId, companyId, 'Dahab contract'],
    );
    await pool.query(
      `insert into crm.delivery_projects (id, workspace_id, name, company_id, opportunity_id, created_by_uid)
       values ($1, $2, $3, $4, $5, $2)`,
      [projectId, workspaceId, 'Dahab delivery', companyId, opportunityId],
    );
    await pool.query(
      `insert into crm.delivery_projects (id, workspace_id, name, created_by_uid)
       values ($1, $2, $3, $2)`,
      [unlinkedProjectId, workspaceId, 'Unlinked delivery'],
    );
    await pool.query(
      `insert into crm.delivery_projects (id, workspace_id, name, company_id, created_by_uid)
       values ($1, $2, $3, $4, $2)`,
      [arabicProjectId, workspaceId, 'Arabic delivery', arabicCompanyId],
    );
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from crm.workspaces where id = any($1::text[])', [[workspaceId, otherWorkspaceId]]);
    await closeDbPool();
  });

  it('returns the linked company and opportunity ids and names', async () => {
    const result = await deliveryProjectsPage(user(workspaceId), {});
    expect(result.status).toBe(200);
    const projects = (result.body as { projects: Array<Record<string, unknown>> }).projects;
    expect(projects.find((project) => project.id === projectId)).toMatchObject({
      companyId,
      companyName: 'Dahab Hostel',
      companyNameAr: null,
      companyNameEn: 'Dahab Hostel',
      opportunityId,
      opportunityName: 'Dahab contract',
    });
  });

  it('keeps a project with no links in the list, with empty link fields', async () => {
    const result = await deliveryProjectsPage(user(workspaceId), {});
    const projects = (result.body as { projects: Array<Record<string, unknown>> }).projects;
    expect(projects.find((project) => project.id === unlinkedProjectId)).toMatchObject({
      companyId: null,
      companyName: '',
      companyNameAr: null,
      companyNameEn: null,
      opportunityId: null,
      opportunityName: null,
    });
  });

  it('returns both company names so the UI can choose by locale', async () => {
    const result = await deliveryProjectsPage(user(workspaceId), {});
    const projects = (result.body as { projects: Array<Record<string, unknown>> }).projects;
    expect(projects.find((project) => project.id === arabicProjectId)).toMatchObject({
      companyId: arabicCompanyId,
      companyName: 'فندق دهب',
      companyNameAr: 'فندق دهب',
      companyNameEn: 'Dahab Hostel',
    });
  });

  it('returns both company names from the project detail', async () => {
    const result = await deliveryProjectGet(user(workspaceId), { id: arabicProjectId });
    expect(result.status).toBe(200);
    expect((result.body as { project: Record<string, unknown> }).project).toMatchObject({
      companyId: arabicCompanyId,
      companyName: 'فندق دهب',
      companyNameAr: 'فندق دهب',
      companyNameEn: 'Dahab Hostel',
    });
  });

  it('does not reach a company or an opportunity from another workspace', async () => {
    const result = await deliveryProjectsPage(user(otherWorkspaceId), {});
    const projects = (result.body as { projects: Array<Record<string, unknown>> }).projects;
    expect(projects).toEqual([]);
  });
});
