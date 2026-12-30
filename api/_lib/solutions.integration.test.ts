import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

/**
 * The brief list's status filter, and a partial update that leaves the rest of the row alone.
 *
 * Both exist because the gate was green on code that did neither. The filter built `b.status = 2`
 * instead of `b.status = $2` - a text column compared to an integer, which PostgreSQL refuses - and
 * the update path rewrote every column from a snapshot it had read first, so two partial edits could
 * lose one another. Neither is reachable from a mocked app test, so neither was covered until now.
 */
integration('solution briefs: filters and partial updates (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const wsA = `sol-ws-a-${run}`;
  const wsB = `sol-ws-b-${run}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let solutions: typeof import('./solutions');

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    solutions = await import('./solutions');
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)', [
      wsA,
      `${wsA}@example.invalid`,
      wsB,
      `${wsB}@example.invalid`,
    ]);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[wsA, wsB]]);
      const db = await import('./db');
      await db.closeDbPool();
    }
  });

  it('creates a localized hospitality blueprint as one draft without replacing an existing plan', async () => {
    const blueprints = await import('./solutionBlueprint');
    const saved = await solutions.solutionBriefSave(userA, { title: `hospitality-${run}` });
    const briefId = (saved.body as { brief: { id: string } }).brief.id;
    const input = { briefId, templateKey: 'pms', locale: 'ar' };
    expect((await blueprints.solutionBlueprintSave(userA, { ...input, templateKey: 'unknown' })).status).toBe(400);
    const created = await blueprints.solutionBlueprintSave(userA, input);
    expect(created.status).toBe(200);
    const plan = created.body as { blueprint: { id: string; status: string }; steps: Array<{ name: string; position: number }> };
    expect(plan.blueprint.status).toBe('draft');
    expect(plan.steps).toHaveLength(8);
    expect(plan.steps[0]).toMatchObject({ name: 'مراجعة المتطلبات', position: 0 });
    expect(plan.steps[7].position).toBe(7);
    expect((await blueprints.solutionBlueprintSave(userA, input)).status).toBe(409);
    const reread = await blueprints.solutionBlueprintGet(userA, { briefId });
    expect(reread.body).toMatchObject({ blueprint: { id: plan.blueprint.id }, steps: plan.steps });
  });

  it('refuses every write in a demo workspace', async () => {
    // The generic write path refuses a demo workspace, but this module writes its own statements, so
    // it has to repeat the check - and it did not: the brief, requirement and risk saves all went
    // through, which is a demo workspace being edited through a door the generic path keeps shut.
    const demoWs = `sol-demo-${run}`;
    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email, is_demo) values ($1,$1,$2,true)',
      [demoWs, `${demoWs}@example.invalid`],
    );
    const demoUser = { uid: demoWs, email: `${demoWs}@example.invalid`, emailVerified: true };

    const brief = await solutions.solutionBriefSave(demoUser, { title: 'Demo brief' });
    expect(brief.status).toBe(403);
    expect((brief.body as { code?: string }).code).toBe('DEMO_READ_ONLY');

    const requirement = await solutions.solutionRequirementSave(demoUser, { briefId: 'any', statement: 'x' });
    expect(requirement.status).toBe(403);
    const risk = await solutions.solutionRiskSave(demoUser, { briefId: 'any', description: 'x' });
    expect(risk.status).toBe(403);

    const stored = await pool.query('select count(*)::int n from crm.solution_briefs where workspace_id = $1', [demoWs]);
    expect(stored.rows[0].n).toBe(0);
    await pool.query('delete from crm.workspaces where id = $1', [demoWs]);
  });

  it('captures a version that later edits do not change, and only in its own workspace', async () => {
    const saved = await solutions.solutionBriefSave(userA, { title: `versioned-${run}`, problem: 'before' });
    const briefId = (saved.body as { brief: { id: string } }).brief.id;
    await solutions.solutionRequirementSave(userA, { briefId, statement: 'Arabic invoices' });

    const captureVersion = { briefId, label: 'First', kind: 'version' };
    expect((await solutions.solutionBriefSave(userB, { captureVersion })).status).toBe(404);
    expect((await solutions.solutionBriefSave(userA, { captureVersion: { ...captureVersion, kind: 'other' } })).status).toBe(400);
    expect((await solutions.solutionBriefSave(userA, { captureVersion: { ...captureVersion, label: '  ' } })).status).toBe(400);
    expect((await solutions.solutionBriefSave(userA, { captureVersion: { ...captureVersion, label: 'x'.repeat(201) } })).body).toMatchObject({ code: 'too_long' });
    expect((await solutions.solutionBriefSave(userA, { captureVersion })).body).toMatchObject({ version: { versionNo: 1 } });

    await solutions.solutionBriefSave(userA, { id: briefId, problem: 'after' });
    expect((await solutions.solutionBriefSave(userA, { captureVersion: { ...captureVersion, label: 'Second', kind: 'alternative' } })).body)
      .toMatchObject({ version: { versionNo: 2 } });

    const read = await solutions.solutionBriefGet(userA, { id: briefId });
    const versions = (read.body as { versions: Array<{ versionNo: number; kind: string; snapshot: { brief: { problem: string }; requirements: unknown[] } }> }).versions;
    expect(versions.map((v) => [v.versionNo, v.kind, v.snapshot.brief.problem])).toEqual([[2, 'alternative', 'after'], [1, 'version', 'before']]);
    expect(versions[1].snapshot.requirements).toEqual([expect.objectContaining({ statement: 'Arabic invoices', kind: 'functional' })]);
    expect(JSON.stringify(versions)).not.toContain('workspace_id');
    expect(read.body).toMatchObject({ hasOlderVersions: false });
  });

  it('links a brief to the market system it builds, by name, and never to another workspace\'s (BR-72)', async () => {
    const systemOf = (ws: string) => `${ws}-booking-b`;
    for (const ws of [wsA, wsB]) {
      await pool.query(
        `insert into crm.sectors (id, workspace_id, code, name_ar, name_en, level) values ($1, $2, 'hotels-b', 'فنادق', 'Hotels', 'type')`,
        [`${ws}-hotels-b`, ws],
      );
      await pool.query(
        `insert into crm.market_systems (id, workspace_id, sector_id, code, name_ar, name_en, category, position)
         values ($1, $2, $3, 'booking', 'محرك حجز', 'Booking engine', 'direct_sales', 1)`,
        [systemOf(ws), ws, `${ws}-hotels-b`],
      );
    }
    const created = await solutions.solutionBriefSave(userA, { title: `system-${run}`, systemId: systemOf(wsA) });
    const brief = (created.body as { brief: { id: string; system: unknown } }).brief;
    expect(brief.system).toEqual({ id: systemOf(wsA), nameAr: 'محرك حجز', nameEn: 'Booking engine' });

    expect((await solutions.solutionBriefSave(userA, { id: brief.id, systemId: systemOf(wsB) })).body).toMatchObject({
      code: 'bad_system',
    });
    // A partial edit of another field leaves the link alone.
    const edited = await solutions.solutionBriefSave(userA, { id: brief.id, problem: 'Direct bookings' });
    expect((edited.body as { brief: { system: { id: string } } }).brief.system.id).toBe(systemOf(wsA));
    const cleared = await solutions.solutionBriefSave(userA, { id: brief.id, systemId: '' });
    expect((cleared.body as { brief: { system: unknown } }).brief.system).toBeNull();

    // A system that is removed leaves the brief standing, with no link.
    await solutions.solutionBriefSave(userA, { id: brief.id, systemId: systemOf(wsA) });
    // The market map counts the solutions building each system.
    const { marketSystemsMap } = await import('./marketSystems');
    const map = (await marketSystemsMap(userA, {})).body as { systems: { id: string; solutions: number }[] };
    expect(map.systems.find((row) => row.id === systemOf(wsA))?.solutions).toBe(1);
    await pool.query('delete from crm.market_systems where id = $1', [systemOf(wsA)]);
    const read = await solutions.solutionBriefGet(userA, { id: brief.id });
    expect((read.body as { brief: { system: unknown } }).brief.system).toBeNull();
  });

  it('reads a version whose snapshot is incomplete, and says when older versions are left out', async () => {
    const saved = await solutions.solutionBriefSave(userA, { title: `long-history-${run}` });
    const briefId = (saved.body as { brief: { id: string } }).brief.id;
    await pool.query(
      `insert into crm.solution_brief_versions (workspace_id, brief_id, version_no, kind, label, snapshot, created_by_uid)
       select $1, $2, n, 'version', 'v' || n, case when n = $3 then '{}'::jsonb else '{"brief":{"title":"old"}}'::jsonb end, $1
         from generate_series(1, $3::int) n`,
      [wsA, briefId, solutions.VERSION_LIMIT + 1],
    );
    const body = (await solutions.solutionBriefGet(userA, { id: briefId })).body as {
      versions: Array<{ versionNo: number; snapshot: unknown }>; hasOlderVersions: boolean; versionLimit: number;
    };
    expect(body.versions).toHaveLength(solutions.VERSION_LIMIT);
    expect(body).toMatchObject({ hasOlderVersions: true, versionLimit: solutions.VERSION_LIMIT });
    expect(body.versions[0].snapshot).toBeNull();
    expect(body.versions[1].snapshot).toMatchObject({ brief: { title: 'old', problem: '' }, requirements: [], blueprint: null, steps: [] });
  });

  it('filters the list by status without breaking the statement', async () => {
    const draft = await solutions.solutionBriefSave(userA, { title: `draft-${run}`, problem: 'p' });
    expect(draft.status).toBe(200);
    const approved = await solutions.solutionBriefSave(userA, { title: `approved-${run}`, status: 'approved' });
    expect(approved.status).toBe(200);

    // The statement binds the status as a parameter. When the `$` went missing this returned 503
    // for every value except 'all', which is why the first assertion is the status, not the rows.
    const filtered = await solutions.solutionBriefsPage(userA, { status: 'approved' });
    expect(filtered.status).toBe(200);
    const briefs = (filtered.body as { briefs: Array<{ title: string; status: string }> }).briefs;
    expect(briefs.map((brief) => brief.title)).toEqual([`approved-${run}`]);
    expect(briefs.every((brief) => brief.status === 'approved')).toBe(true);

    // 'all' stays a filter that means "no filter", not a value the column has to hold.
    const all = await solutions.solutionBriefsPage(userA, { status: 'all' });
    expect(all.status).toBe(200);
    expect((all.body as { briefs: unknown[] }).briefs.length).toBeGreaterThanOrEqual(2);

    // An unknown status is refused in the API's words rather than silently ignored.
    const bad = await solutions.solutionBriefsPage(userA, { status: 'submitted' });
    expect(bad.status).toBe(400);
    expect((bad.body as { code?: string }).code).toBe('invalid_status');
  });

  it('updates only the fields the request names', async () => {
    const created = await solutions.solutionBriefSave(userA, {
      title: `partial-${run}`,
      problem: 'the original problem',
      scopeIncluded: 'the original scope',
      feasibilityNotes: 'the original note',
    });
    expect(created.status).toBe(200);
    const id = (created.body as { brief: { id: string } }).brief.id;

    const updated = await solutions.solutionBriefSave(userA, { id, problem: 'the new problem' });
    expect(updated.status).toBe(200);
    const brief = (updated.body as { brief: Record<string, unknown> }).brief;
    expect(brief.problem).toBe('the new problem');
    // The point of the test: everything the request did not name is still what it was.
    expect(brief.title).toBe(`partial-${run}`);
    expect(brief.scopeIncluded).toBe('the original scope');
    expect(brief.feasibilityNotes).toBe('the original note');
    expect(brief.status).toBe('draft');
  });

  it('refuses an empty title instead of letting the constraint answer with a 500', async () => {
    const created = await solutions.solutionBriefSave(userA, { title: `empty-${run}` });
    const id = (created.body as { brief: { id: string } }).brief.id;

    const refused = await solutions.solutionBriefSave(userA, { id, title: '   ' });
    expect(refused.status).toBe(400);
    expect((refused.body as { code?: string }).code).toBe('title_required');

    // And the row is untouched.
    const read = await solutions.solutionBriefGet(userA, { id });
    expect((read.body as { brief: { title: string } }).brief.title).toBe(`empty-${run}`);
  });

  it('never reads another workspace briefs, filtered or not', async () => {
    const listed = await solutions.solutionBriefsPage(userB, { status: 'approved' });
    expect(listed.status).toBe(200);
    expect((listed.body as { briefs: unknown[] }).briefs).toHaveLength(0);
  });
});
