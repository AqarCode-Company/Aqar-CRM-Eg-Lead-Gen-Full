import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDbPool, getDbPool, type AuthUser } from './db.js';
import { syncTemplates } from './messageTemplates.js';
import { sealSecret } from './secretBox.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('WhatsApp template sync tenant boundary against PostgreSQL', () => {
  const run = randomUUID().slice(0, 8);
  const workspace = `template-test-${run}`;
  const foreignWorkspace = `template-foreign-${run}`;
  const accountId = `template-account-${run}`;
  const user = { uid: workspace, email: null, emailVerified: true } as AuthUser;
  let pool: ReturnType<typeof getDbPool>;

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', databaseUrl!);
    vi.stubEnv('ASSISTANT_ENCRYPTION_KEY', randomBytes(32).toString('base64'));
    pool = getDbPool();
    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2),($3,$3,$4)',
      [workspace, `${workspace}@example.invalid`, foreignWorkspace, `${foreignWorkspace}@example.invalid`],
    );
    await pool.query(
      `insert into crm.channel_accounts
         (id, workspace_id, channel, external_key, display_name, status, settings, credentials_ciphertext)
       values ($1,$2,'whatsapp',$3,'Test WABA','connected',$4::jsonb,$5)`,
      [accountId, workspace, `phone-${run}`, JSON.stringify({ waba_id: `waba-${run}` }), sealSecret('fixture-token')],
    );
    // Historical corruption: the account belongs to this caller, but the template row claims
    // another workspace. The ID-only FK and global account/name/language unique key permit it.
    await pool.query(
      `insert into crm.whatsapp_templates
         (id, workspace_id, channel_account_id, name, language, category, status, body, variables)
       values ($1,$2,$3,'existing_template','ar','utility','pending','FOREIGN-PRIVATE-BODY','[]'::jsonb)`,
      [randomUUID(), foreignWorkspace, accountId],
    );
  });

  afterAll(async () => {
    await pool.query('delete from crm.workspaces where id = any($1)', [[workspace, foreignWorkspace]]);
    await closeDbPool();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('does not update a foreign template row while still storing this workspace\'s templates', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      data: [
        { id: 'meta-existing', name: 'existing_template', language: 'ar', category: 'UTILITY', status: 'APPROVED',
          components: [{ type: 'BODY', text: 'UPDATED-FOREIGN-BODY' }] },
        { id: 'meta-owned', name: 'owned_template', language: 'ar', category: 'UTILITY', status: 'APPROVED',
          components: [{ type: 'BODY', text: 'OWNED-BODY' }] },
      ],
    }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetcher);

    const result = await syncTemplates(user);
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ stored: 1, approved: 2 });

    const foreign = await pool.query(
      `select workspace_id, body, status from crm.whatsapp_templates
        where channel_account_id = $1 and name = 'existing_template' and language = 'ar'`,
      [accountId],
    );
    expect(foreign.rows).toEqual([{ workspace_id: foreignWorkspace, body: 'FOREIGN-PRIVATE-BODY', status: 'pending' }]);

    const owned = await pool.query(
      `select workspace_id, body, status from crm.whatsapp_templates
        where channel_account_id = $1 and name = 'owned_template' and language = 'ar'`,
      [accountId],
    );
    expect(owned.rows).toEqual([{ workspace_id: workspace, body: 'OWNED-BODY', status: 'approved' }]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
