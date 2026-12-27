import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { calendarDay } from './research';

describe('calendarDay', () => {
  it('keeps a real day, clears an empty one, and refuses the rest', () => {
    expect(calendarDay('2026-02-28')).toBe('2026-02-28');
    expect(calendarDay('')).toBeNull();
    expect(calendarDay('2026-02-30')).toBeUndefined();
    expect(calendarDay('28/02/2026')).toBeUndefined();
  });
});

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('research projects (PostgreSQL)', () => {
  const wsA = `research-a-${randomUUID()}`;
  const wsB = `research-b-${randomUUID()}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  const sourceA = `source-${randomUUID()}`;
  const sourceB = `source-${randomUUID()}`;
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let research: typeof import('./research');

  type Answer = { status: number; body: unknown };
  const idOf = (answer: Answer) => {
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    return (answer.body as { id: string }).id;
  };
  const refusal = (answer: Answer) => [answer.status, (answer.body as { code?: string }).code];
  const read = async (id: string) =>
    (await research.researchProjectGet(userA, { id })).body as {
      project: Record<string, unknown>;
      items: { id: string; kind: string; body: string; state: string; position: number }[];
      findings: { id: string; certainty: string; questionId: string | null; sources: { id: string }[] }[];
      validations: { outcome: string; hypothesisId: string; findingId: string | null }[];
    };
  const newProject = async () => idOf(await research.researchProjectSave(userA, { title: 'Hotel demand in Dahab' }));

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    pool = (await import('./db')).getDbPool();
    research = await import('./research');
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)', [
      wsA, userA.email, wsB, userB.email,
    ]);
    await pool.query(
      `insert into crm.evidence_sources (id, workspace_id, url, title)
       values ($1, $2, 'https://example.invalid/a', 'Report A'), ($3, $4, 'https://example.invalid/b', 'Report B')`,
      [sourceA, wsA, sourceB, wsB],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[wsA, wsB]]);
      await (await import('./db')).closeDbPool();
    }
  });

  it('stores the market and the place, and lists a study under everything that contains it', async () => {
    const key = (name: string) => `${wsA}-${name}`;
    for (const owner of [wsA, wsB]) {
      const own = (name: string) => `${owner}-${name}`;
      await pool.query(
        `insert into crm.sectors (id, workspace_id, code, name_ar, name_en, level, parent_id) values
           ($2, $1, 'stays', 'إقامة', 'Stays', 'business', null), ($3, $1, 'small', 'صغيرة', 'Small', 'niche', $2),
           ($4, $1, 'hotels', 'فنادق', 'Hotels', 'type', $3)`,
        [owner, own('stays'), own('small'), own('hotels')],
      );
      await pool.query(
        "insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1, $2, 'EG', 'مصر', 'Egypt', 'EGP')",
        [own('eg'), owner],
      );
      await pool.query(
        `insert into crm.regions (id, workspace_id, country_id, name_ar, name_en, level, parent_id, direction) values
           ($2, $1, $4, 'جنوب سيناء', 'South Sinai', 'governorate', null, 'east'), ($3, $1, $4, 'دهب', 'Dahab', 'city', $2, null)`,
        [owner, own('sinai'), own('dahab'), own('eg')],
      );
    }
    const save = (input: Record<string, unknown>) => research.researchProjectSave(userA, { title: 'Scoped', ...input });
    const dahab = idOf(await save({ market: key('hotels'), place: key('dahab') }));
    const east = idOf(await save({ market: key('small'), place: `${key('eg')}:east` }));
    const listed = async (scope: Record<string, string>) => {
      const answer = await research.researchProjectsPage(userA, scope);
      return (answer.body as { projects: { id: string }[] }).projects.map((row) => row.id).sort();
    };

    expect((await read(dahab)).project).toMatchObject({ market: key('hotels'), place: key('dahab'), placeEn: 'Dahab', marketEn: 'Hotels' });
    expect((await read(east)).project).toMatchObject({ place: `${key('eg')}:east`, direction: 'east', placeEn: 'Egypt' });
    expect(await listed({ market: key('stays'), place: `${key('eg')}:east` })).toEqual([dahab, east].sort());
    expect(await listed({ place: key('eg') })).toEqual([dahab, east].sort());
    expect(await listed({ place: key('sinai') })).toEqual([dahab]);
    expect(await listed({ market: key('hotels') })).toEqual([dahab]);
    expect(await listed({ place: `${key('eg')}:west` })).toEqual([]);

    // A request that does not name the place leaves it, and an empty one clears it.
    idOf(await research.researchProjectSave(userA, { id: dahab, title: 'Renamed' }));
    expect((await read(dahab)).project).toMatchObject({ place: key('dahab') });
    idOf(await research.researchProjectSave(userA, { id: dahab, place: `${key('eg')}:east` }));
    expect((await read(dahab)).project).toMatchObject({ place: `${key('eg')}:east`, market: key('hotels') });
    idOf(await research.researchProjectSave(userA, { id: dahab, market: '', place: '' }));
    expect((await read(dahab)).project).toMatchObject({ place: null, market: null });

    expect(refusal(await save({ market: `${wsB}-hotels` }))).toEqual([400, 'bad_market']);
    expect(refusal(await save({ place: `${wsB}-dahab` }))).toEqual([400, 'bad_place']);
    expect(refusal(await save({ place: `${key('sinai')}:east` }))).toEqual([400, 'bad_place']);
  });

  it('opens with the questions it is given, and briefs the market and place it studies', async () => {
    const key = (name: string) => `${wsA}-${name}`;
    const place = key('dahab');
    const ideaId = key('idea');
    await pool.query("insert into crm.ideas (id, workspace_id, title) values ($1, $2, 'Booking sites')", [ideaId, wsA]);
    await pool.query(
      `insert into crm.companies (id, workspace_id, sector_id, country_id, governorate_id, city_id, name_ar, website_status, phone, last_contact_at) values
         ($2, $1, $6, $7, $8, $9, 'one', 'none', '0100', now()), ($3, $1, $6, $7, $8, $9, 'two', 'unknown', null, null),
         ($4, $1, $6, $7, null, null, 'elsewhere', 'none', '0101', null), ($5, $10, $11, $12, null, null, 'other', 'none', '0102', null)`,
      [wsA, key('c1'), key('c2'), key('c3'), `${wsB}-c1`, key('hotels'), key('eg'), key('sinai'), place, wsB, `${wsB}-hotels`, `${wsB}-eg`],
    );
    await pool.query(
      `insert into crm.competitors (id, workspace_id, display_name, normalized_name, country_code) values
         ($2, $1, 'Fresh', 'fresh', 'EG'), ($3, $1, 'Old', 'old', 'EG'), ($4, $1, 'Unpriced', 'unpriced', 'EG')`,
      [wsA, key('k1'), key('k2'), key('k3')],
    );
    await pool.query(
      `insert into crm.competitor_pricing_observations (id, workspace_id, competitor_id, amount_min, currency, observed_at) values
         ($2, $1, $4, 100, 'EGP', now()), ($3, $1, $5, 90, 'EGP', now() - interval '200 days')`,
      [wsA, key('o1'), key('o2'), key('k1'), key('k2')],
    );
    const id = idOf(
      await research.researchProjectSave(userA, {
        title: 'Dahab', market: key('hotels'), place, ideaId, questions: ['Who buys?', ' ', 'At what price?'],
      }),
    );
    expect((await read(id)).items.map((item) => [item.kind, item.body, item.state, item.position])).toEqual([
      ['question', 'Who buys?', 'open', 0],
      ['question', 'At what price?', 'open', 1],
    ]);
    idOf(await research.researchFindingSave(userA, { projectId: id, body: 'Seen', certainty: 'verified', sourceIds: [sourceA] }));

    const listed = (await research.researchProjectsPage(userA, { ideaId })).body as { projects: { id: string }[] };
    expect(listed.projects.map((row) => row.id)).toEqual([id]);

    const brief = async (scope: Record<string, string>) => (await research.researchBrief(userA, scope)).body;
    expect(await brief({ market: key('hotels'), place })).toMatchObject({
      clients: { total: 2, needSite: 1, siteUnknown: 1, noPhone: 1, contacted: 1 },
      competitors: { total: 0 },
      sources: { total: 1, stale: 1 },
    });
    expect(await brief({ place: key('eg') })).toMatchObject({
      clients: { total: 3 },
      competitors: { total: 3, noPrice: 1, stalePrice: 1 },
    });
    expect(await brief({ place: `${wsB}-eg` })).toMatchObject({ clients: { total: 0 }, sources: { total: 0 } });

    expect(refusal(await research.researchProjectSave(userA, { title: 'x', questions: 'Who?' }))).toEqual([400, 'invalid_questions']);
    expect(refusal(await research.researchProjectSave(userA, { title: 'x', questions: ['y'.repeat(1001)] }))).toEqual([400, 'too_long']);
  });

  it('runs from a question to a conclusion, and keeps every test of a hypothesis', async () => {
    const id = await newProject();
    expect(refusal(await research.researchProjectTransition(userA, { id, transition: 'start' }))).toEqual([409, 'question_required']);
    const questionId = idOf(await research.researchItemSave(userA, { projectId: id, kind: 'question', body: 'Who books in winter?' }));
    idOf(await research.researchItemSave(userA, { projectId: id, kind: 'question', body: 'At what price?' }));
    const hypothesisId = idOf(await research.researchItemSave(userA, { projectId: id, kind: 'hypothesis', body: 'Divers do' }));
    idOf(await research.researchProjectTransition(userA, { id, transition: 'start' }));

    const findingId = idOf(await research.researchFindingSave(userA, {
      projectId: id, body: 'Most winter guests dive', certainty: 'verified', questionId, sourceIds: [sourceA, sourceA],
    }));
    idOf(await research.researchValidationSave(userA, { projectId: id, hypothesisId, outcome: 'inconclusive', note: 'Small sample' }));
    idOf(await research.researchValidationSave(userA, { projectId: id, hypothesisId, findingId, outcome: 'supported', note: 'Second survey' }));

    expect(refusal(await research.researchProjectTransition(userA, { id, transition: 'conclude' }))).toEqual([409, 'conclusion_required']);
    idOf(await research.researchItemSave(userA, { projectId: id, kind: 'conclusion', body: 'Target dive centres' }));
    idOf(await research.researchProjectTransition(userA, { id, transition: 'conclude' }));

    const record = await read(id);
    expect(record.project).toMatchObject({ status: 'concluded', questionCount: 2, openQuestionCount: 2, findingCount: 1 });
    expect(record.project.concludedAt).not.toBeNull();
    expect(record.items.filter((item) => item.kind === 'question').map((item) => item.position)).toEqual([0, 1]);
    expect(record.items.find((item) => item.id === hypothesisId)?.state).toBe('supported');
    expect(record.validations.map((row) => row.outcome)).toEqual(['supported', 'inconclusive']);
    expect(record.findings[0]).toMatchObject({ questionId, sources: [{ id: sourceA }] });

    // Closed means closed, for the project and for what hangs off it, until it is reopened.
    for (const attempt of [
      research.researchProjectSave(userA, { id, title: 'Changed' }),
      research.researchItemSave(userA, { projectId: id, kind: 'question', body: 'Late' }),
      research.researchFindingDelete(userA, { projectId: id, id: findingId }),
    ]) expect(refusal(await attempt)).toEqual([409, 'project_closed']);
    idOf(await research.researchProjectTransition(userA, { id, transition: 'reopen' }));
    idOf(await research.researchFindingDelete(userA, { projectId: id, id: findingId }));
    const reopened = await read(id);
    expect(reopened.project.concludedAt).toBeNull();
    expect(reopened.validations[0]).toMatchObject({ outcome: 'supported', findingId: null });

    const trail = await pool.query("select action from crm.audit_logs where workspace_id = $1 and entity = 'research_project' and entity_id = $2 order by created_at", [wsA, id]);
    // Every write that can change what the log says leaves a row: the three items and the finding
    // are in it now, not only the project's own moves.
    expect(trail.rows.map((row) => row.action)).toEqual([
      'research_created', 'research_item_added', 'research_item_added', 'research_item_added',
      'research_start', 'research_finding_added', 'research_validated', 'research_validated',
      'research_item_added', 'research_conclude', 'research_reopen', 'research_finding_removed',
    ]);
  });

  it('updates only the fields a project save names, and reads the client rule off the stored row', async () => {
    const companyId = `company-${randomUUID()}`;
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_en, sector_id, country_id) values ($1, $2, 'Client', 'sector', 'eg')`,
      [companyId, wsA],
    );
    const id = idOf(await research.researchProjectSave(userA, {
      title: 'Client research', summary: 'Kept summary', scope: 'client', companyId,
      startsOn: '2026-12-01', dueOn: '2026-12-31',
    }));
    expect(idOf(await research.researchProjectSave(userA, { id, title: 'Renamed' }))).toBe(id);
    const afterTitle = await read(id);
    // The title moved; nothing the request did not name did.
    expect(afterTitle.project).toMatchObject({
      title: 'Renamed', summary: 'Kept summary', scope: 'client', companyId,
      startsOn: '2026-12-01', dueOn: '2026-12-31',
    });
    // Client research still names its company, so clearing it is refused rather than silently kept.
    expect(refusal(await research.researchProjectSave(userA, { id, companyId: '' }))).toEqual([400, 'company_required']);
    expect(refusal(await research.researchProjectSave(userA, { id }))).toEqual([400, 'no_fields']);
    const auditRow = await pool.query<{ changed_fields: string[] }>(
      "select changed_fields from crm.audit_logs where workspace_id = $1 and entity_id = $2 and action = 'research_updated' order by created_at limit 1",
      [wsA, id],
    );
    expect(auditRow.rows[0].changed_fields).toEqual(['title']);
  });

  it('calls a finding verified only while it cites a source, and moves a hypothesis only by a test', async () => {
    const projectId = await newProject();
    const finding = { projectId, body: 'Rates rose 12%' };
    expect(refusal(await research.researchFindingSave(userA, { ...finding, certainty: 'verified' }))).toEqual([400, 'source_required']);
    const id = idOf(await research.researchFindingSave(userA, { ...finding, certainty: 'verified', sourceIds: [sourceA] }));
    expect(refusal(await research.researchFindingSave(userA, { ...finding, id, certainty: 'verified', sourceIds: [] }))).toEqual([400, 'source_required']);
    idOf(await research.researchFindingSave(userA, { ...finding, id, certainty: 'estimate', sourceIds: [] }));
    expect((await read(projectId)).findings[0]).toMatchObject({ certainty: 'estimate', sources: [] });

    const hypothesis = { projectId, kind: 'hypothesis', body: 'Prices follow flights' };
    expect(refusal(await research.researchItemSave(userA, { ...hypothesis, state: 'supported' }))).toEqual([400, 'invalid_state']);
    const hypothesisId = idOf(await research.researchItemSave(userA, hypothesis));
    idOf(await research.researchValidationSave(userA, { projectId, hypothesisId, outcome: 'refuted', note: 'No link' }));
    expect(refusal(await research.researchItemSave(userA, { ...hypothesis, id: hypothesisId, state: 'untested' }))).toEqual([409, 'validation_required']);
    // Rewording it is still allowed and does not touch the outcome.
    idOf(await research.researchItemSave(userA, { projectId, id: hypothesisId, body: 'Prices follow flight volume' }));
    expect((await read(projectId)).items[0]).toMatchObject({ state: 'refuted', body: 'Prices follow flight volume' });
  });

  it('refuses a client project without its company, and dates that run backwards', async () => {
    const save = (body: Record<string, unknown>) => research.researchProjectSave(userA, { title: 'Client study', ...body });
    expect(refusal(await save({ scope: 'client' }))).toEqual([400, 'company_required']);
    expect(refusal(await save({ scope: 'client', companyId: 'nobody' }))).toEqual([400, 'bad_company']);
    expect(refusal(await save({ startsOn: '2026-03-02', dueOn: '2026-03-01' }))).toEqual([400, 'invalid_dates']);
    expect(refusal(await save({ dueOn: '2026-02-30' }))).toEqual([400, 'invalid_date']);
    const id = idOf(await save({ startsOn: '2026-03-01', dueOn: '2026-03-31' }));
    expect((await read(id)).project).toMatchObject({ startsOn: '2026-03-01', dueOn: '2026-03-31' });
  });

  it('shows and changes nothing across workspaces, and cites no foreign source', async () => {
    const projectId = await newProject();
    const other = await newProject();
    const question = idOf(await research.researchItemSave(userA, { projectId: other, kind: 'question', body: 'Elsewhere' }));
    expect(refusal(await research.researchProjectGet(userB, { id: projectId }))).toEqual([404, 'not_found']);
    expect(refusal(await research.researchProjectTransition(userB, { id: projectId, transition: 'archive' }))).toEqual([404, 'not_found']);
    expect(refusal(await research.researchItemSave(userB, { projectId, kind: 'question', body: 'Mine now' }))).toEqual([404, 'not_found']);
    expect((await research.researchProjectsPage(userB, {})).body).toEqual({ projects: [], hasMore: false });
    expect(refusal(await research.researchFindingSave(userA, { projectId, body: 'x', sourceIds: [sourceB] }))).toEqual([400, 'bad_source']);
    // A question of this workspace, but of another project.
    expect(refusal(await research.researchFindingSave(userA, { projectId, body: 'x', questionId: question }))).toEqual([400, 'bad_question']);
  });

  it('keeps archived projects out of the list until they are asked for', async () => {
    const id = await newProject();
    idOf(await research.researchProjectTransition(userA, { id, transition: 'archive' }));
    const ids = async (body: object) =>
      ((await research.researchProjectsPage(userA, body)).body as { projects: { id: string }[] }).projects.map((row) => row.id);
    expect(await ids({})).not.toContain(id);
    expect(await ids({ status: 'archived', search: 'DAHAB' })).toContain(id);
    expect(refusal(await research.researchProjectsPage(userA, { status: 'nope' }))).toEqual([400, 'invalid_status']);
  });

  it('refuses a demo workspace', async () => {
    const demo = `research-demo-${randomUUID()}`;
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email, is_demo) values ($1, $1, $2, true)', [demo, `${demo}@example.invalid`]);
    const user = { uid: demo, email: `${demo}@example.invalid`, emailVerified: true };
    expect(refusal(await research.researchProjectSave(user, { title: 'x' }))).toEqual([403, 'DEMO_READ_ONLY']);
    await pool.query('delete from crm.workspaces where id = $1', [demo]);
  });
});
