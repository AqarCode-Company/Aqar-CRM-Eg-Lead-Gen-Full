import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

/**
 * The apply path against a real database, in a throwaway workspace: the write, the audit row, the
 * field sources and the proposal state land together, a second apply writes nothing, and a change
 * that does not match what the owner approved is refused without touching the record.
 */
integration('applying an approved proposal', () => {
  const run = randomUUID().slice(0, 8);
  const ws = `applytest-${run}`;
  const company = `${ws}-co`;
  const foreignWs = `${ws}-other`;
  const user = { uid: ws, email: `${ws}@example.invalid`, emailVerified: true };
  let mod: typeof import('./proposalApply');
  let pool: ReturnType<typeof import('./db').getDbPool>;

  const payload = {
    companyId: company,
    website: 'https://example.invalid/',
    fields: {
      email: {
        value: 'info@example.invalid',
        quote: 'mailto:info@example.invalid',
        sourceUrl: 'https://example.invalid/contact',
        observedAt: '2026-12-17T08:00:00.000Z',
      },
    },
  };

  const ops = [
    {
      op: 'update' as const,
      collection: 'companies',
      id: company,
      data: {
        email: 'info@example.invalid',
        searchTokens: ['فندق', 'example'],
        searchText: 'فندق الاختبار info example invalid',
        updatedAt: '__SERVER_TIMESTAMP__',
      },
    },
    {
      op: 'set' as const,
      collection: 'auditLogs',
      id: `${ws}-audit`,
      data: {
        actorType: 'assistant',
        actorLabel: 'mostafa@example.invalid',
        action: 'assistant_apply',
        entity: 'company',
        entityId: company,
        changedFields: ['email'],
        createdAt: '__SERVER_TIMESTAMP__',
      },
    },
  ];

  async function newProposal(status: string, companyId = company): Promise<string> {
    const id = randomUUID();
    await pool.query(
      `insert into crm.assistant_proposals (id, workspace_id, tool, summary, payload, status, decided_at)
       values ($1, $2, 'enrich_company', 'بيانات من موقع الشركة: email', $3::jsonb, $4, now())`,
      [id, ws, JSON.stringify({ ...payload, companyId }), status],
    );
    return id;
  }

  const row = async () =>
    (await pool.query('select email, search_text from crm.companies where id = $1', [company])).rows[0];
  const count = async (table: string) =>
    Number(
      (await pool.query(`select count(*)::int as n from crm.${table} where workspace_id = $1`, [ws])).rows[0].n,
    );

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    mod = await import('./proposalApply');
    pool = db.getDbPool();
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2)', [ws, `${ws}@example.invalid`]);
    // The relationship validator checks persisted company references on partial updates too.
    // Seed valid same-workspace parents so this integration test exercises proposal application,
    // not an intentionally invalid sector/country fixture.
    await pool.query(
      `insert into crm.sectors (id, workspace_id, code, name_ar, name_en)
       values ('t', $1, 'test', 'اختبار', 'Test')`,
      [ws],
    );
    await pool.query(
      `insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency)
       values ('t', $1, 'TST', 'اختبار', 'Test', 'TST')`,
      [ws],
    );
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id, website, search_text)
       values ($1,$2,'فندق الاختبار','t','t','https://example.invalid/','فندق الاختبار')`,
      [company, ws],
    );
  });

  afterAll(async () => {
    await pool.query('delete from crm.workspaces where id = any($1::text[])', [[ws, foreignWs]]);
    await pool.end();
  });

  it('writes the record, the audit row, the source and the proposal state together', async () => {
    const id = await newProposal('approved');
    const result = await mod.applyProposal(user, { id, ops });
    expect(result.status).toBe(200);
    expect(await row()).toMatchObject({ email: 'info@example.invalid' });
    expect(await count('audit_logs')).toBe(1);
    const sources = await pool.query(
      'select field, value, source_url, quote, proposal_id from crm.company_field_sources where workspace_id = $1',
      [ws],
    );
    expect(sources.rows).toEqual([
      {
        field: 'email',
        value: 'info@example.invalid',
        source_url: 'https://example.invalid/contact',
        quote: 'mailto:info@example.invalid',
        proposal_id: id,
      },
    ]);
    const proposal = await pool.query('select status, result from crm.assistant_proposals where id = $1', [id]);
    expect(proposal.rows[0].status).toBe('applied');
    expect(proposal.rows[0].result.fieldSources).toBe(1);
  });

  it('writes nothing on a second apply and returns the stored result', async () => {
    const id = (
      await pool.query("select id from crm.assistant_proposals where workspace_id = $1 and status = 'applied' limit 1", [ws])
    ).rows[0].id;
    const again = await mod.applyProposal(user, { id, ops });
    expect(again.status).toBe(200);
    expect((again.body as { alreadyApplied?: boolean }).alreadyApplied).toBe(true);
    expect(await count('audit_logs')).toBe(1);
    expect(await count('company_field_sources')).toBe(1);
  });

  it('refuses a value the owner did not approve, and leaves the proposal approved', async () => {
    const id = await newProposal('approved');
    const tampered = [{ ...ops[0], data: { ...ops[0].data, email: 'someone.else@example.invalid' } }];
    const result = await mod.applyProposal(user, { id, ops: tampered });
    expect(result.status).toBe(400);
    expect(String((result.body as { error: string }).error)).toContain('different email');
    expect(await row()).toMatchObject({ email: 'info@example.invalid' });
    const proposal = await pool.query('select status, result from crm.assistant_proposals where id = $1', [id]);
    expect(proposal.rows[0].status).toBe('approved');
    expect(proposal.rows[0].result.error).toContain('different email');
  });

  it('refuses a proposal that is not approved', async () => {
    const id = await newProposal('proposed');
    const result = await mod.applyProposal(user, { id, ops });
    expect(result.status).toBe(409);
    expect(await row()).toMatchObject({ email: 'info@example.invalid' });
  });

  it('refuses a write to a record outside the proposal', async () => {
    const id = await newProposal('approved');
    const result = await mod.applyProposal(user, { id, ops: [{ ...ops[0], id: `${ws}-other` }] });
    expect(result.status).toBe(400);
  });

  it('refuses a proposal that targets a company in another workspace, and leaves it approved', async () => {
    await pool.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2)', [
      foreignWs,
      `${foreignWs}@example.invalid`,
    ]);
    await pool.query(
      `insert into crm.sectors (id, workspace_id, code, name_ar, name_en) values ($1,$2,'test','اختبار','Test')`,
      [`${foreignWs}-sector`, foreignWs],
    );
    await pool.query(
      `insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency) values ($1,$2,'TST','اختبار','Test','TST')`,
      [`${foreignWs}-country`, foreignWs],
    );
    const foreignCompany = `${foreignWs}-co`;
    await pool.query(
      `insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id)
       values ($1,$2,'شركة أخرى',$3,$4)`,
      [foreignCompany, foreignWs, `${foreignWs}-sector`, `${foreignWs}-country`],
    );

    const id = await newProposal('approved', foreignCompany);
    const result = await mod.applyProposal(user, {
      id,
      ops: [{ op: 'update', collection: 'companies', id: foreignCompany, data: { email: 'info@example.invalid' } }],
    });

    expect(result.status).toBe(404);
    const proposal = await pool.query('select status, result from crm.assistant_proposals where id = $1', [id]);
    expect(proposal.rows[0].status).toBe('approved');
    expect(proposal.rows[0].result.errorCode).toBe('company_missing');
    // No provenance row was written for the foreign company.
    expect(await count('company_field_sources')).toBe(1);
  });
});
