import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The audit-history read, without a database.
 *
 * The read is one record of one workspace: the workspace is bound first, from the identity, and the
 * entity and its id are bound, not interpolated. A record id from another workspace therefore
 * returns nothing rather than a hint that it exists.
 */

const recorded: Array<{ sql: string; params: unknown[] }> = [];
let rows: Array<Record<string, unknown>> = [];

const pool = {
  query: async (sql: string, params?: unknown[]) => {
    recorded.push({ sql, params: params ?? [] });
    return { rows, rowCount: rows.length };
  },
};

vi.mock('./db.js', () => ({ getDbPool: () => pool }));

const { auditHistoryPage } = await import('./auditHistory.js');

const user = { uid: 'workspace-1', email: 'owner@example.invalid', emailVerified: true };

const entry = {
  id: 'audit-1',
  action: 'idea_evaluated',
  entity: 'idea',
  entity_id: 'idea-1',
  actor_type: 'user',
  actor_label: 'owner@example.invalid',
  changed_fields: ['evaluation_impact'],
  previous_values: { impact: 3 },
  new_values: { impact: 4 },
  created_at: new Date('2026-12-24T10:00:00.000Z'),
};

beforeEach(() => {
  recorded.length = 0;
  rows = [entry];
});

describe('audit-history', () => {
  it('reads one record of one workspace, newest first', async () => {
    const result = await auditHistoryPage(user as never, { entity: 'idea', entityId: 'idea-1' });

    expect(result.status).toBe(200);
    const { sql, params } = recorded[0];
    expect(sql).toContain('workspace_id = $1');
    expect(sql).toContain('entity = $2');
    expect(sql).toContain('entity_id = $3');
    expect(sql).toContain('order by created_at desc');
    expect(params.slice(0, 3)).toEqual(['workspace-1', 'idea', 'idea-1']);
  });

  it('carries who changed what: the actor and both value snapshots', async () => {
    const result = await auditHistoryPage(user as never, { entity: 'idea', entityId: 'idea-1' });
    const entries = (result.body as { entries: Array<Record<string, unknown>> }).entries;
    expect(entries[0]).toMatchObject({
      actorLabel: 'owner@example.invalid',
      changedFields: ['evaluation_impact'],
      previousValues: { impact: 3 },
      newValues: { impact: 4 },
    });
  });

  it('does not disclose audit history for a record in another workspace', async () => {
    rows = [];
    const result = await auditHistoryPage(user as never, { entity: 'company', entityId: 'foreign-company' });

    expect(result.status).toBe(200);
    expect((result.body as { entries: unknown[] }).entries).toEqual([]);
    expect(recorded[0].params.slice(0, 3)).toEqual(['workspace-1', 'company', 'foreign-company']);
    expect(recorded[0].sql).toContain('workspace_id = $1');
  });

  it('requires a record: an entity without an id is refused rather than answered with everything', async () => {
    const result = await auditHistoryPage(user as never, { entity: 'idea' });
    expect(result.status).toBe(400);
    expect(recorded).toHaveLength(0);
  });

  it('pages with a keyset cursor and caps the page size', async () => {
    await auditHistoryPage(user as never, {
      entity: 'idea',
      entityId: 'idea-1',
      limit: 5000,
      cursor: { createdAt: '2026-12-24T09:00:00.000Z', id: 'audit-0' },
    });
    const { sql, params } = recorded[0];
    expect(sql).toContain('(created_at, id) <');
    // The page size is 200, not the 5000 asked for, plus the one extra row that reveals a next page.
    expect(params[params.length - 1]).toBe(201);
  });
});
