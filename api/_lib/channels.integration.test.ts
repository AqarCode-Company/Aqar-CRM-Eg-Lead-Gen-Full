import { describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

/**
 * The inbox view is a switch, and a switch that drops or duplicates a row would be invisible until a
 * client noticed. This proves the view returns exactly the rows social_replies already held for the
 * two channels that were there before it existed.
 */
integration('crm.inbox_items against crm.social_replies', () => {
  it('returns the same rows, and the same columns the inbox read before', async () => {
    const { getDbPool } = await import('./db');
    const pool = getDbPool();
    const direct = await pool.query<{ n: string }>(
      `select count(*)::text as n from crm.social_replies r
        where not exists (select 1 from crm.channel_accounts ca where ca.social_account_id = r.account_id)`,
    );
    const viaView = await pool.query<{ n: string }>(
      `select count(*)::text as n from crm.inbox_items i join crm.social_replies r on (i.workspace_id, i.id) = (r.workspace_id, r.id)
        where not exists (select 1 from crm.channel_accounts ca where ca.social_account_id = r.account_id)`,
    );
    expect(viaView.rows[0].n).toBe(direct.rows[0].n);

    const sample = await pool.query(
      `select id, kind, external_id, author_name, body, received_at, status, draft, draft_source,
              display_name, platform
         from crm.inbox_items where channel in ('facebook', 'instagram') limit 1`,
    );
    if (sample.rowCount) {
      expect(sample.rows[0]).toHaveProperty('display_name');
      expect(sample.rows[0]).toHaveProperty('platform');
      expect(sample.rows[0]).toHaveProperty('draft_source');
    }
  });

  it('adds the channel rows without inventing any', async () => {
    const { getDbPool } = await import('./db');
    const pool = getDbPool();
    const channelRows = await pool.query<{ n: string }>(
      `select count(*)::text as n from crm.inbox_items where channel in ('whatsapp', 'telegram')`,
    );
    const messages = await pool.query<{ n: string }>(
      `select count(*)::text as n from crm.channel_messages m join crm.channel_accounts a on a.id = m.channel_account_id
        where a.channel in ('whatsapp', 'telegram')`,
    );
    expect(channelRows.rows[0].n).toBe(messages.rows[0].n);
  });
});
