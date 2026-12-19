import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDbPool, getDbPool } from './db.js';
import { storeRoutedInbound } from './channelInbound.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('channel conversation workspace boundaries (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const workspace = `conversation-owner-${run}`;
  const foreignWorkspace = `conversation-foreign-${run}`;
  const accountId = `conversation-account-${run}`;
  const conversationId = `conversation-foreign-row-${run}`;
  const externalContact = `contact-${run}`;
  const providerMessageId = `provider-message-${run}`;
  let pool: ReturnType<typeof getDbPool>;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl!;
    pool = getDbPool();
    await pool.query(
      'insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2),($3,$3,$4)',
      [workspace, `${workspace}@example.invalid`, foreignWorkspace, `${foreignWorkspace}@example.invalid`],
    );
    await pool.query(
      `insert into crm.channel_accounts (id, workspace_id, channel, external_key, display_name, status)
       values ($1,$2,'whatsapp',$3,'Owner account','connected')`,
      [accountId, workspace, `external-${run}`],
    );

    // Simulate a legacy conversation whose channel account belongs to another workspace.
    await pool.query('alter table crm.channel_conversations drop constraint if exists channel_conversations_workspace_account_fk');
    try {
      await pool.query(
        `insert into crm.channel_conversations
           (id, workspace_id, channel_account_id, external_contact, display_name, last_inbound_at, window_expires_at)
         values ($1,$2,$3,$4,'Foreign contact','2026-12-01T10:00:00Z','2026-12-02T10:00:00Z')`,
        [conversationId, foreignWorkspace, accountId, externalContact],
      );
    } finally {
      await pool.query(
        `alter table crm.channel_conversations add constraint channel_conversations_workspace_account_fk
         foreign key (workspace_id, channel_account_id) references crm.channel_accounts (workspace_id, id)
         on delete cascade not valid`,
      );
    }
  });

  afterAll(async () => {
    await pool.query('delete from crm.workspaces where id = any($1)', [[workspace, foreignWorkspace]]);
    await closeDbPool();
  });

  it('fails closed without updating a legacy conversation owned by another workspace', async () => {
    const client = await pool.connect();
    try {
      await expect(storeRoutedInbound(client, {
        id: accountId,
        workspace_id: workspace,
        credentials_ciphertext: null,
      }, {
        providerId: providerMessageId,
        externalContact,
        displayName: 'Unauthorized overwrite',
        kind: 'text',
        text: 'This must not change the foreign conversation.',
        timestamp: new Date('2026-12-02T09:00:00Z'),
        raw: { fixture: true },
      }, new Date('2026-12-02T09:00:00Z'))).rejects.toThrow('Channel conversation workspace mismatch.');
    } finally {
      client.release();
    }

    const conversation = await pool.query(
      `select workspace_id, display_name, last_inbound_at from crm.channel_conversations where id = $1`,
      [conversationId],
    );
    expect(conversation.rows).toEqual([{
      workspace_id: foreignWorkspace,
      display_name: 'Foreign contact',
      last_inbound_at: new Date('2026-12-01T10:00:00Z'),
    }]);
    const messages = await pool.query(
      'select count(*)::int count from crm.channel_messages where channel_account_id = $1 and external_id = $2',
      [accountId, providerMessageId],
    );
    expect(messages.rows[0].count).toBe(0);
  });
});
