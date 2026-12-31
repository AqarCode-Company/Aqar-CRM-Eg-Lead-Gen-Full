import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The two delivery guards that need no database: what a malformed field does, and how a milestone
 * position is allocated.
 *
 * Both shipped wrong and the gate was green on them. A malformed date was written as null, which
 * silently deleted the stored one; and a position was read with `max(position) + 1` in one statement
 * and inserted in another, so two concurrent adds could take the same number. Neither is reachable
 * from a mocked app test, and an integration test needs a database - a recording pool sees both.
 */

const recorded: Array<{ sql: string; params: unknown[] }> = [];
let existingProject: Record<string, unknown> | null = null;
let demoWorkspace = false;
let projectPageRows: Array<Record<string, unknown>> = [];

const pool = {
  query: async (sql: string, params?: unknown[]) => {
    recorded.push({ sql, params: params ?? [] });
    if (/from crm\.delivery_projects p[\s\S]*order by p\.updated_at desc, p\.id desc/i.test(sql)) {
      return { rows: projectPageRows, rowCount: projectPageRows.length };
    }
    if (/^\s*select p\.id/.test(sql)) return { rows: existingProject ? [existingProject] : [], rowCount: existingProject ? 1 : 0 };
    if (/^\s*select coalesce\(max\(position\)/.test(sql)) return { rows: [{ position: 3 }], rowCount: 1 };
    if (/^\s*select is_demo from crm\.workspaces/.test(sql)) {
      return { rows: [{ is_demo: demoWorkspace }], rowCount: 1 };
    }
    if (/^\s*select 1 from crm\.delivery_projects/.test(sql)) {
      return { rows: existingProject ? [{ '?column?': 1 }] : [], rowCount: existingProject ? 1 : 0 };
    }
    if (/^\s*update crm\.delivery_projects/.test(sql)) {
      return { rows: [{ ...existingProject }], rowCount: 1 };
    }
    if (/^\s*insert into crm\.delivery_milestones/.test(sql)) {
      return {
        rows: [{ id: 'ms-new', name: 'Kickoff', position: 3, status: 'pending', due_at: null, reached_at: null }],
        rowCount: 1,
      };
    }
    return { rows: [], rowCount: 0 };
  },
  connect: async () => ({
    query: pool.query,
    release: () => {},
  }),
};

vi.mock('./db.js', () => ({ getDbPool: () => pool }));

const { deliveryDeliverableSave, deliveryMilestoneSave, deliveryProjectSave, deliveryProjectsPage } = await import('./delivery.js');

const user = { uid: 'workspace-1', email: 'owner@example.invalid', emailVerified: true };
const projectRow = {
  id: 'project-1',
  workspace_id: 'workspace-1',
  name: 'Dahab onboarding',
  client_name: 'Dahab Hostel',
  handover_notes: '',
  status: 'planned',
  health: 'unknown',
  sla_target_days: 14,
  started_at: null,
  due_at: new Date('2026-12-31T00:00:00.000Z'),
  created_at: new Date('2026-12-24T00:00:00.000Z'),
  updated_at: new Date('2026-12-24T00:00:00.000Z'),
};

beforeEach(() => {
  recorded.length = 0;
  existingProject = { ...projectRow };
  demoWorkspace = false;
  projectPageRows = [];
});

describe('a malformed field on a project save', () => {
  it('refuses an unparseable date instead of writing null over the stored one', async () => {
    const result = await deliveryProjectSave(user as never, { id: 'project-1', dueAt: '31/12/2026 soon' });

    expect(result.status).toBe(400);
    expect((result.body as { code?: string }).code).toBe('invalid_field');
    expect((result.body as { error: string }).error).toContain('dueAt');
    // The refusal happens before any write: no update statement was built.
    expect(recorded.some((entry) => /^\s*update crm\.delivery_projects/.test(entry.sql))).toBe(false);
  });

  it('refuses a non-numeric SLA target the same way', async () => {
    const result = await deliveryProjectSave(user as never, { id: 'project-1', slaTargetDays: 'two weeks' });

    expect(result.status).toBe(400);
    expect((result.body as { error: string }).error).toContain('slaTargetDays');
    expect(recorded.some((entry) => /^\s*update crm\.delivery_projects/.test(entry.sql))).toBe(false);
  });

  it('still lets an explicit empty value clear the column', async () => {
    const result = await deliveryProjectSave(user as never, { id: 'project-1', dueAt: '' });

    expect(result.status).toBe(200);
    const update = recorded.find((entry) => /^\s*update crm\.delivery_projects/.test(entry.sql));
    expect(update).toBeTruthy();
    expect(update?.sql).toContain('due_at = $');
    expect(update?.params).toContain(null);
  });
});

describe('milestone position allocation', () => {
  it('locks the project row before reading the next position', async () => {
    const result = await deliveryMilestoneSave(user as never, { projectId: 'project-1', name: 'Kickoff' });

    expect(result.status).toBe(200);
    const lock = recorded.findIndex((entry) => /from crm\.delivery_projects[\s\S]*for update/.test(entry.sql));
    const readPosition = recorded.findIndex((entry) => /select coalesce\(max\(position\)/.test(entry.sql));
    const insert = recorded.findIndex((entry) => /^\s*insert into crm\.delivery_milestones/.test(entry.sql));

    expect(lock).toBeGreaterThanOrEqual(0);
    // The order is the guarantee: the lock is taken before the position is read, and the insert
    // comes after it, inside the same transaction.
    expect(lock).toBeLessThan(readPosition);
    expect(readPosition).toBeLessThan(insert);
    expect((result.body as { milestone: { position: number } }).milestone.position).toBe(3);
  });

  it('refuses a project that is not in this workspace, before allocating anything', async () => {
    existingProject = null;

    const result = await deliveryMilestoneSave(user as never, { projectId: 'someone-elses', name: 'Kickoff' });

    expect(result.status).toBe(404);
    expect(recorded.some((entry) => /^\s*insert into crm\.delivery_milestones/.test(entry.sql))).toBe(false);
  });
});

describe('a demo workspace', () => {
  it('is read-only, the way the rest of the API treats it', async () => {
    demoWorkspace = true;

    const project = await deliveryProjectSave(user as never, { name: 'Demo project' });
    expect(project.status).toBe(403);
    expect((project.body as { code?: string }).code).toBe('DEMO_READ_ONLY');

    const milestone = await deliveryMilestoneSave(user as never, { projectId: 'project-1', name: 'Kickoff' });
    expect(milestone.status).toBe(403);

    // Nothing was written: no update and no insert reached the pool.
    expect(recorded.some((entry) => /^\s*(update|insert into) crm\.delivery/.test(entry.sql))).toBe(false);
  });
});

describe('a status or a health the request names', () => {
  it('refuses a status the schema does not allow instead of writing the fallback', async () => {
    const result = await deliveryProjectSave(user as never, { id: 'project-1', status: 'in-progress' });

    expect(result.status).toBe(400);
    expect((result.body as { code?: string }).code).toBe('invalid_field');
    expect((result.body as { error: string }).error).toContain('status');
    // Refused before any write: an update would have stored 'planned' over the stored status.
    expect(recorded.some((entry) => /^\s*update crm\.delivery_projects/.test(entry.sql))).toBe(false);
  });

  it('refuses an unknown health the same way', async () => {
    const result = await deliveryProjectSave(user as never, { id: 'project-1', health: 'yellow' });

    expect(result.status).toBe(400);
    expect((result.body as { code?: string }).code).toBe('invalid_field');
    expect((result.body as { error: string }).error).toContain('health');
    expect(recorded.some((entry) => /^\s*update crm\.delivery_projects/.test(entry.sql))).toBe(false);
  });

  it('still writes a value the schema allows', async () => {
    const result = await deliveryProjectSave(user as never, { id: 'project-1', status: 'in_progress' });

    expect(result.status).toBe(200);
    const update = recorded.find((entry) => /^\s*update crm\.delivery_projects/.test(entry.sql));
    expect(update?.sql).toContain('status = $');
    expect(update?.params).toContain('in_progress');
  });

  it('keeps the fallback for a field the request does not name', async () => {
    const result = await deliveryProjectSave(user as never, { id: 'project-1', name: 'Renamed' });

    expect(result.status).toBe(200);
    const update = recorded.find((entry) => /^\s*update crm\.delivery_projects/.test(entry.sql));
    // Only the named field is assigned; status and health are left as the row holds them.
    expect(update?.sql).not.toContain('status = $');
    expect(update?.sql).not.toContain('health = $');
  });
});

describe('a value longer than its column', () => {
  it('refuses a project name that would be stored shortened', async () => {
    const result = await deliveryProjectSave(user as never, { id: 'project-1', name: 'x'.repeat(201) });

    expect(result.status).toBe(400);
    expect((result.body as { code?: string }).code).toBe('too_long');
    expect((result.body as { error: string }).error).toContain('name');
    expect(recorded.some((entry) => /^\s*update crm\.delivery_projects/.test(entry.sql))).toBe(false);
  });

  it('refuses an overlong client name and handover note on create, before inserting', async () => {
    const client = await deliveryProjectSave(user as never, { name: 'Dahab', clientName: 'c'.repeat(201) });
    expect(client.status).toBe(400);
    expect((client.body as { code?: string }).code).toBe('too_long');

    const notes = await deliveryProjectSave(user as never, { name: 'Dahab', handoverNotes: 'n'.repeat(4001) });
    expect(notes.status).toBe(400);
    expect((notes.body as { error: string }).error).toContain('handoverNotes');

    expect(recorded.some((entry) => /^\s*insert into crm\.delivery_projects/.test(entry.sql))).toBe(false);
  });

  it('keeps a name at the limit exactly as it was sent', async () => {
    const name = 'y'.repeat(200);
    const result = await deliveryProjectSave(user as never, { id: 'project-1', name });

    expect(result.status).toBe(200);
    const update = recorded.find((entry) => /^\s*update crm\.delivery_projects/.test(entry.sql));
    expect(update?.params).toContain(name);
  });

  it('refuses an overlong milestone or deliverable name', async () => {
    const milestone = await deliveryMilestoneSave(user as never, { projectId: 'project-1', name: 'm'.repeat(201) });
    expect(milestone.status).toBe(400);
    expect((milestone.body as { code?: string }).code).toBe('too_long');

    const deliverable = await deliveryDeliverableSave(user as never, { projectId: 'project-1', name: 'd'.repeat(201) });
    expect(deliverable.status).toBe(400);
    expect((deliverable.body as { code?: string }).code).toBe('too_long');

    expect(recorded.some((entry) => /^\s*insert into crm\.delivery_(milestones|deliverables)/.test(entry.sql))).toBe(false);
  });
});

describe('the project list filter', () => {
  it('refuses a status the schema does not allow instead of returning an empty list', async () => {
    const result = await deliveryProjectsPage(user as never, { status: 'in-progress' });

    expect(result.status).toBe(400);
    expect((result.body as { code?: string }).code).toBe('invalid_status');
    // Refused before the statement was built, so a typo cannot read as "no projects".
    expect(recorded).toHaveLength(0);
  });

  it('binds a status the schema allows as a parameter', async () => {
    const result = await deliveryProjectsPage(user as never, { status: 'in_progress' });

    expect(result.status).toBe(200);
    expect(recorded[0].sql).toContain('p.status = $2');
    expect(recorded[0].params.slice(0, 2)).toEqual(['workspace-1', 'in_progress']);
  });

  it('leaves the statement unfiltered for "all" and for an absent status', async () => {
    await deliveryProjectsPage(user as never, { status: 'all' });
    expect(recorded[0].sql).not.toContain('p.status =');

    recorded.length = 0;
    await deliveryProjectsPage(user as never, {});
    expect(recorded[0].sql).not.toContain('p.status =');
  });

  it('searches project and linked company names with a workspace-qualified predicate', async () => {
    const result = await deliveryProjectsPage(user as never, { search: 'Royal Tanta', limit: 20 });

    expect(result.status).toBe(200);
    expect(recorded[0].sql).toContain('p.workspace_id = $1');
    expect(recorded[0].sql).toContain('p.name ilike $2');
    expect(recorded[0].sql).toContain('search_company.workspace_id = $1');
    expect(recorded[0].params).toEqual(['workspace-1', '%Royal Tanta%', 21]);
  });

  it('rejects malformed cursors before issuing a query', async () => {
    const result = await deliveryProjectsPage(user as never, { cursor: { id: 'project-1', updatedAt: 'not-a-date' } });

    expect(result.status).toBe(400);
    expect((result.body as { code?: string }).code).toBe('invalid_cursor');
    expect(recorded).toHaveLength(0);
  });

  it('returns a bounded page and a stable updatedAt/id cursor when another row exists', async () => {
    projectPageRows = [
      { ...projectRow, id: 'project-c', updated_at: new Date('2026-12-24T03:00:00.000Z') },
      { ...projectRow, id: 'project-b', updated_at: new Date('2026-12-24T02:00:00.000Z') },
      { ...projectRow, id: 'project-a', updated_at: new Date('2026-12-24T01:00:00.000Z') },
    ];

    const result = await deliveryProjectsPage(user as never, { limit: 2 });
    const body = result.body as { projects: Array<{ id: string }>; hasMore: boolean; nextCursor: { updatedAt: Date; id: string } | null };

    expect(body.projects.map((project) => project.id)).toEqual(['project-c', 'project-b']);
    expect(body.hasMore).toBe(true);
    expect(body.nextCursor).toMatchObject({ id: 'project-b', updatedAt: projectPageRows[1].updated_at });
    expect(recorded[0].sql).toContain('order by p.updated_at desc, p.id desc');
    expect(recorded[0].params.at(-1)).toBe(3);
  });

  it('keeps the search filter on later cursor pages', async () => {
    await deliveryProjectsPage(user as never, {
      search: 'Client', limit: 2, cursor: { updatedAt: '2026-12-24T00:00:00.000Z', id: 'project-2' },
    });

    expect(recorded[0].sql).toContain('p.name ilike $2');
    expect(recorded[0].sql).toContain('(p.updated_at, p.id) < ($3::timestamptz, $4)');
    expect(recorded[0].params).toEqual(['workspace-1', '%Client%', '2026-12-24T00:00:00.000Z', 'project-2', 3]);
  });
});

it('returns the workspace-scoped company and opportunity links in the project list', async () => {
  projectPageRows = [{ ...projectRow, company_id: 'company-1', company_name_ar: 'فندق دهب', company_name_en: 'Dahab Hostel',
    opportunity_id: 'opportunity-1', opportunity_name: 'Dahab contract' }];
  const result = await deliveryProjectsPage(user as never, {});
  expect(result.body).toMatchObject({ projects: [{
    id: 'project-1', companyId: 'company-1', companyName: 'فندق دهب',
    companyNameAr: 'فندق دهب', companyNameEn: 'Dahab Hostel',
    opportunityId: 'opportunity-1', opportunityName: 'Dahab contract',
  }] });
  const query = recorded[0];
  expect(query.sql).toMatch(/left join crm\.companies c on c\.workspace_id = p\.workspace_id and c\.id = p\.company_id/);
  expect(query.sql).toMatch(/left join crm\.opportunities o on o\.workspace_id = p\.workspace_id and o\.id = p\.opportunity_id/);
  expect(query.params[0]).toBe('workspace-1');
});
