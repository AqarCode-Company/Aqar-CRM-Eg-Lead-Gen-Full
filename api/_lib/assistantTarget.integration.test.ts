import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('proposal targets and the stored test result', () => {
  const run = randomUUID().slice(0, 8);
  const ws = `targettest-${run}`;
  const other = `targettest-other-${run}`;
  let mod: typeof import('./assistant');
  let pool: ReturnType<typeof import('./db').getDbPool>;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    process.env.ASSISTANT_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    const db = await import('./db');
    mod = await import('./assistant');
    const { sealSecret } = await import('./secretBox');
    pool = db.getDbPool();
    for (const id of [ws, other]) await pool.query(`insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2)`, [id, `${id}@example.invalid`]);
    await pool.query(`insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id, phone, website) values ($1,$2,'فندق الاختبار','t','t','0100000000','https://old.example')`, [`${ws}-co`, ws]);
    await pool.query(`insert into crm.assistant_providers (id, workspace_id, kind, label, base_url, key_ciphertext, key_hint, models) values ($1,$2,'openai_compatible','Stub','https://stub.invalid/v1',$3,'…stub','[]'::jsonb)`, [`${ws}-prov`, ws, sealSecret('stub-key')]);
  });

  afterAll(async () => {
    await pool.query(`delete from crm.workspaces where id = any($1)`, [[ws, other]]);
    await pool.end();
  });

  it('names the record, links it and shows the values an update replaces', async () => {
    const t = await mod.describeProposalTarget(ws, 'update_company', { companyId: `${ws}-co`, phone: '0111111111', website: 'https://new.example', city: 'x' });
    expect(t).toMatchObject({ mode: 'update', entity: 'company', name: 'فندق الاختبار', href: `/companies/${ws}-co` });
    expect(t.before).toEqual({ phone: '0100000000', website: 'https://old.example' });
  });

  it('says a create is new, and does not name a record from another workspace', async () => {
    expect(await mod.describeProposalTarget(ws, 'create_company', { nameAr: 'جديد' })).toMatchObject({ mode: 'new', id: null, name: null });
    const cross = await mod.describeProposalTarget(other, 'update_company', { companyId: `${ws}-co`, phone: '1' });
    expect(cross.name).toBeNull();
    expect(cross.href).toBeNull();
    expect(cross.before).toEqual({});
  });

  it('keeps the outcome of a connection test on the provider, failed or not', async () => {
    const failing = (async () => new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
    const r = await mod.retestAssistantProvider({ uid: ws, email: null, emailVerified: true }, { id: `${ws}-prov` }, failing);
    expect((r.body as { ok: boolean }).ok).toBe(false);
    const row = (await pool.query(`select last_test_ok, last_test_error, last_test_at from crm.assistant_providers where id = $1`, [`${ws}-prov`])).rows[0];
    expect(row.last_test_ok).toBe(false);
    expect(row.last_test_error).toBeTruthy();
    expect(row.last_test_at).not.toBeNull();
    expect((await mod.retestAssistantProvider({ uid: other, email: null, emailVerified: true }, { id: `${ws}-prov` }, failing)).status).toBe(404);
  });
});
