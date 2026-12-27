import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('ideas workspace boundaries and lifecycle (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const wsA = `idea-ws-a-${run}`;
  const wsB = `idea-ws-b-${run}`;
  const userA = { uid: wsA, email: `${wsA}@example.invalid`, emailVerified: true };
  const userB = { uid: wsB, email: `${wsB}@example.invalid`, emailVerified: true };
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let ideas: typeof import('./ideas');
  let ideaId = '';
  let oppA = '';
  let oppB = '';

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    ideas = await import('./ideas');

    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2), ($3,$3,$4)',
      [wsA, `${wsA}@example.invalid`, wsB, `${wsB}@example.invalid`],
    );
    for (const ws of [wsA, wsB]) {
      await pool.query(
        `insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1,$2,'test','اختبار','Test')`,
        [`${ws}-sec`, ws],
      );
      await pool.query(
        `insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1,$2,'TST','اختبار','Test','TST')`,
        [`${ws}-cty`, ws],
      );
      await pool.query(
        `insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id) values ($1,$2,'شركة',$3,$4)`,
        [`${ws}-co`, ws, `${ws}-sec`, `${ws}-cty`],
      );
      await pool.query(
        `insert into crm.opportunities (id, workspace_id, company_id, company_name, sector_id, title, stage_code)
         values ($1,$2,$3,'شركة',$4,'فرصة','new')`,
        [`${ws}-opp`, ws, `${ws}-co`, `${ws}-sec`],
      );
    }
    oppA = `${wsA}-opp`;
    oppB = `${wsB}-opp`;

    const created = await ideas.ideaSave(userA, { title: 'فكرة اختبار', summary: 'ملخص' });
    expect(created.status).toBe(200);
    ideaId = (created.body as { idea: { id: string } }).idea.id;
  });

  afterAll(async () => {
    if (pool) {
      await pool.query('delete from crm.workspaces where id = any($1::text[])', [[wsA, wsB]]);
      const db = await import('./db');
      await db.closeDbPool();
    }
  });

  it('never reads or renames another workspace idea', async () => {
    expect((await ideas.ideaGet(userB, { id: ideaId })).status).toBe(404);
    expect((await ideas.ideaSave(userB, { id: ideaId, title: 'hijack' })).status).toBe(404);
    const listed = await ideas.ideasPage(userB, {});
    expect((listed.body as { ideas: unknown[] }).ideas).toHaveLength(0);
  });

  it('refuses a sector or company from another workspace', async () => {
    expect((await ideas.ideaSave(userA, { id: ideaId, sectorId: `${wsB}-sec` })).status).toBe(400);
    expect((await ideas.ideaSave(userA, { id: ideaId, companyId: `${wsB}-co` })).status).toBe(400);
    expect((await ideas.ideaSave(userA, { id: ideaId, sectorId: `${wsA}-sec` })).status).toBe(200);
  });

  it('files an idea under a type, not under the business above it', async () => {
    await pool.query("insert into crm.sectors (id, workspace_id, code, name_ar, name_en, level) values ($1, $2, 'biz', 'بزنس', 'Business', 'business')", [`${wsA}-biz`, wsA]);
    expect((await ideas.ideaSave(userA, { id: ideaId, sectorId: `${wsA}-biz` })).status).toBe(400);
  });

  it('lets exactly one of two concurrent transitions win', async () => {
    const [first, second] = await Promise.all([
      ideas.ideaTransition(userA, { id: ideaId, transition: 'submit' }),
      ideas.ideaTransition(userA, { id: ideaId, transition: 'submit' }),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    const stored = await pool.query('select status from crm.ideas where id = $1', [ideaId]);
    expect(stored.rows[0].status).toBe('submitted');
  });

  it('converts once, idempotently, and only to a target in the workspace', async () => {
    // Reach the validated state through the real transitions.
    expect((await ideas.ideaTransition(userA, { id: ideaId, transition: 'review' })).status).toBe(200);
    expect((await ideas.ideaTransition(userA, { id: ideaId, transition: 'validate' })).status).toBe(400);
    expect(
      (await ideas.ideaTransition(userA, { id: ideaId, transition: 'validate', validationNotes: 'ok' })).status,
    ).toBe(200);
    expect((await ideas.ideaConvert(userA, { id: ideaId, targetType: 'opportunity', targetId: oppB })).status).toBe(400);

    const converted = await ideas.ideaConvert(userA, { id: ideaId, targetType: 'opportunity', targetId: oppA });
    expect(converted.status).toBe(200);
    const again = await ideas.ideaConvert(userA, { id: ideaId, targetType: 'opportunity', targetId: oppA });
    expect(again.status).toBe(200);
    expect((again.body as { alreadyConverted?: boolean }).alreadyConverted).toBe(true);
    expect((await ideas.ideaTransition(userA, { id: ideaId, transition: 'archive' })).status).toBe(409);

    // The list and the single read name the target, so the screen never shows a bare id.
    const page = await ideas.ideasPage(userA, { status: 'converted' });
    const listed = (page.body as { ideas: Array<{ convertedId: string; convertedTitle: string | null }> }).ideas;
    expect(listed).toHaveLength(1);
    expect(listed[0].convertedId).toBe(oppA);
    expect(listed[0].convertedTitle).toBe('فرصة');
    const single = await ideas.ideaGet(userA, { id: ideaId });
    expect((single.body as { idea: { convertedTitle: string | null } }).idea.convertedTitle).toBe('فرصة');
  });

  it('lists the ideas of the market in the header, filed under it or tied to a client in it', async () => {
    const other = `${wsA}-sec-other`;
    await pool.query(
      `insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1,$2,'other','تاني','Other')`,
      [other, wsA],
    );
    const save = async (input: Record<string, unknown>) =>
      ((await ideas.ideaSave(userA, { summary: 'ملخص', ...input })).body as { idea: { id: string } }).idea.id;
    const filed = await save({ title: 'مسجلة في المجال', sectorId: `${wsA}-sec` });
    const client = await save({ title: 'لعميل في المجال', companyId: `${wsA}-co` });
    const elsewhere = await save({ title: 'في مجال تاني', sectorId: other });
    const loose = await save({ title: 'من غير مجال' });
    const ids = async (scope: Record<string, string>) =>
      ((await ideas.ideasPage(userA, { limit: 100, ...scope })).body as { ideas: { id: string }[] }).ideas.map((idea) => idea.id);

    const market = await ids({ market: `${wsA}-sec` });
    expect(market).toEqual(expect.arrayContaining([filed, client]));
    expect(market).not.toContain(elsewhere);
    expect(market).not.toContain(loose);
    // A place belongs to a client: only the idea tied to a client in that country is listed.
    const place = await ids({ place: `${wsA}-cty` });
    expect(place).toContain(client);
    expect(place).not.toContain(filed);
    expect(await ids({ market: `${wsB}-sec` })).toEqual([]);
  });
});
