import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The two writes 0054 depends on, without a database.
 *
 * A won deal becomes a project through `createFromOpportunity`, which used to commit the row with no
 * audit entry, while the checklist paths in the same file wrote one in the same statement. And a
 * manual link wrote `opportunity_id` with no lock and no uniqueness, so a second project could take
 * an opportunity the first already held - 0054's unique index now refuses that, and the refusal has
 * to reach the caller as a sentence instead of a constraint name inside a 500. Both are statements,
 * so a recording pool is enough to see them.
 */

const recorded: Array<{ sql: string; params: unknown[] }> = [];
let dealStatus = 'won';
let existingProject = false;
let selectionOk = true;
let linkError: { code?: string; constraint?: string } | null = null;
let insertError: { code?: string; constraint?: string } | null = null;
const duplicateOpportunity = { code: '23505', constraint: 'delivery_projects_ws_opportunity_uidx' };

const projectRow = {
  id: 'project-from-deal',
  workspace_id: 'workspace-1',
  name: 'Dahab onboarding',
  client_name: 'Dahab Hostel',
  handover_notes: '',
  status: 'planned',
  health: 'unknown',
  sla_target_days: 14,
  started_at: null,
  due_at: null,
  created_at: new Date('2026-12-27T00:00:00.000Z'),
  updated_at: new Date('2026-12-27T00:00:00.000Z'),
};

const pool = {
  query: async (sql: string, params?: unknown[]) => {
    recorded.push({ sql, params: params ?? [] });
    if (/^\s*select is_demo from crm\.workspaces/.test(sql)) {
      return { rows: [{ is_demo: false }], rowCount: 1 };
    }
    if (/^\s*select o\.title/.test(sql)) {
      return {
        rows: [{ title: 'Dahab onboarding', status: dealStatus, company_id: 'company-1', company_name: 'Dahab Hostel' }],
        rowCount: 1,
      };
    }
    if (/^\s*select id from crm\.delivery_projects/.test(sql)) {
      return { rows: existingProject ? [{ id: 'project-existing' }] : [], rowCount: existingProject ? 1 : 0 };
    }
    if (/^\s*with inserted as/.test(sql) && insertError) throw insertError;
    if (/^\s*with inserted as/.test(sql)) return { rows: [projectRow], rowCount: 1 };
    if (/^\s*select\s+\r?\n?\s*\(\$2::text is null/.test(sql) || /company_ok/.test(sql)) {
      return { rows: [{ company_ok: true, opportunity_ok: true, selection_ok: selectionOk }], rowCount: 1 };
    }
    if (/^\s*update crm\.delivery_projects/.test(sql)) {
      if (linkError) throw linkError;
      return { rows: [{ company_id: null, opportunity_id: 'opportunity-1' }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  },
  connect: async () => ({ query: pool.query, release: () => {} }),
};

vi.mock('./db.js', () => ({ getDbPool: () => pool }));

const { deliveryProjectLink, deliveryProjectSave } = await import('./delivery.js');
const user = { uid: 'workspace-1', email: 'owner@example.invalid', emailVerified: true };

beforeEach(() => {
  recorded.length = 0;
  dealStatus = 'won';
  existingProject = false;
  selectionOk = true;
  linkError = null;
  insertError = null;
});

describe('turning a won deal into a delivery project', () => {
  it('writes the project and its audit row in one statement', async () => {
    const saved = await deliveryProjectSave(user, { opportunityId: 'opportunity-1' });
    expect(saved.status).toBe(200);
    const write = recorded.find((entry) => /^\s*with inserted as/.test(entry.sql));
    expect(write).toBeDefined();
    // One statement, so a project cannot appear without the record of who opened it and from which deal.
    expect(write?.sql).toContain('insert into crm.audit_logs');
    expect(write?.sql).toContain("'delivery_project_created'");
    expect(write?.sql).toContain("array['delivery_projects']::text[]");
    expect(write?.params).toContain('owner@example.invalid');
    expect(write?.params).toContain('opportunity-1');
  });

  it('still refuses a deal that is not won, and a deal that already has a project', async () => {
    dealStatus = 'open';
    expect(await deliveryProjectSave(user, { opportunityId: 'opportunity-1' })).toMatchObject({
      status: 409,
      body: { code: 'opportunity_not_won' },
    });
    dealStatus = 'won';
    existingProject = true;
    expect(await deliveryProjectSave(user, { opportunityId: 'opportunity-1' })).toMatchObject({
      status: 409,
      body: { code: 'project_exists' },
    });
    expect(recorded.some((entry) => /^\s*with inserted as/.test(entry.sql))).toBe(false);
  });
});

describe('a handover that loses the race to a manual link', () => {
  it('rolls back and answers 409, and leaves every other failure alone', async () => {
    insertError = duplicateOpportunity;
    expect(await deliveryProjectSave(user, { opportunityId: 'opportunity-1' })).toMatchObject({
      status: 409,
      body: { code: 'project_exists' },
    });
    expect(recorded.at(-1)?.sql).toBe('rollback');
    insertError = { code: '23505', constraint: 'audit_logs_pkey' };
    await expect(deliveryProjectSave(user, { opportunityId: 'opportunity-1' })).rejects.toMatchObject({ code: '23505' });
  });
});

describe('linking a project to an opportunity by hand', () => {
  it('keeps a selected proposal linked to its company', async () => {
    selectionOk = false;
    expect(await deliveryProjectLink(user, { id: 'project-1', companyId: 'another-company' })).toMatchObject({
      status: 409, body: { code: 'proposal_selected' },
    });
  });
  it('answers the unique index with 409 rather than letting the constraint surface as a 500', async () => {
    linkError = duplicateOpportunity;
    expect(await deliveryProjectLink(user, { id: 'project-1', opportunityId: 'opportunity-1' })).toMatchObject({
      status: 409,
      body: { code: 'project_exists' },
    });
  });

  it('leaves every other failure alone', async () => {
    linkError = { code: '23503' };
    await expect(deliveryProjectLink(user, { id: 'project-1', opportunityId: 'opportunity-1' })).rejects.toMatchObject({ code: '23503' });
  });
});
