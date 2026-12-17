/**
 * Seed the assistant's providers into a workspace, the same way the Providers screen saves them:
 * the key is tested with a real call, sealed with ASSISTANT_ENCRYPTION_KEY, and only a masked hint
 * is stored in the clear. Nothing is printed except the masked hint and row ids.
 *
 *   ASSISTANT_ENCRYPTION_KEY=... DATABASE_URL=... \
 *   GEMINI_KEY_FILE=/path/gemini.key OPENROUTER_KEY_FILE=/path/openrouter.key \
 *   npx tsx scripts/seed-assistant-providers.ts            # the only workspace in the database
 *   npx tsx scripts/seed-assistant-providers.ts --rehearse  # throwaway workspace and throwaway
 *                                                           # encryption key, deleted afterwards
 *
 * Gemini is the primary provider; OpenRouter is the fallback, used only because its row is marked
 * allow_fallback. A key sealed with one encryption key cannot be opened with another: run it for
 * real only with the same ASSISTANT_ENCRYPTION_KEY the deployed app has.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';

const rehearse = process.argv.includes('--rehearse');
if (rehearse) process.env.ASSISTANT_ENCRYPTION_KEY = randomBytes(32).toString('base64');

const read = (name: string): string => {
  const file = process.env[name];
  if (!file) throw new Error(`${name} is not set`);
  return fs.readFileSync(file, 'utf8').trim();
};

async function main() {
  const { getDbPool } = await import('../api/_lib/db');
  const assistant = await import('../api/_lib/assistant');
  const pool = getDbPool();

  let workspaceId = process.env.WORKSPACE_ID ?? '';
  if (rehearse) {
    workspaceId = `seedrehearsal-${randomUUID().slice(0, 8)}`;
    await pool.query(`insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2)`, [workspaceId, `${workspaceId}@example.invalid`]);
  } else if (!workspaceId) {
    const all = await pool.query<{ id: string }>(`select id from crm.workspaces`);
    if (all.rows.length !== 1) throw new Error('Set WORKSPACE_ID: the database has more than one workspace.');
    workspaceId = all.rows[0].id;
  }
  const user = { uid: workspaceId, email: null, emailVerified: true };

  try {
    const gemini = await assistant.saveAssistantProvider(user, {
      kind: 'openai_compatible',
      label: 'Google Gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      key: read('GEMINI_KEY_FILE'),
      testModel: 'gemini-3.5-flash-lite',
      allowFallback: false,
    });
    const openrouter = await assistant.saveAssistantProvider(user, {
      kind: 'openrouter',
      label: 'OpenRouter',
      key: read('OPENROUTER_KEY_FILE'),
      allowFallback: true,
    });
    for (const [name, result] of [['gemini', gemini], ['openrouter', openrouter]] as const) {
      const body = result.body as { providerId?: string; keyHint?: string; error?: string; modelsCount?: number };
      console.log(name, result.status, body.error ?? `id=${body.providerId} hint=${body.keyHint} models=${body.modelsCount}`);
      if (result.status !== 200) throw new Error(`${name} was not saved`);
    }
    const geminiId = (gemini.body as { providerId: string }).providerId;
    const probe = await assistant.probeAssistantProvider(user, { id: geminiId, modelId: 'gemini-3.5-flash-lite' });
    console.log('probe gemini-3.5-flash-lite', probe.status, JSON.stringify(probe.body));
    await assistant.updateAssistantSettings(user, { providerId: geminiId, modelId: 'gemini-3.5-flash-lite', enabled: true });
    const rows = await pool.query(
      `select label, kind, allow_fallback, enabled, key_hint, (key_ciphertext is not null) as sealed, jsonb_array_length(models) as models
         from crm.assistant_providers where workspace_id = $1 order by created_at`,
      [workspaceId],
    );
    console.table(rows.rows);
    const settings = await pool.query(`select provider_id, model_id, enabled from crm.assistant_settings where workspace_id = $1`, [workspaceId]);
    console.log('settings', JSON.stringify(settings.rows[0]));
  } finally {
    if (rehearse) {
      await pool.query(`delete from crm.workspaces where id = $1`, [workspaceId]);
      console.log('rehearsal workspace removed');
    }
    await pool.end();
  }
}

main().catch((error) => {
  console.error('seed failed:', error instanceof Error ? error.message : 'unknown error');
  process.exit(1);
});
