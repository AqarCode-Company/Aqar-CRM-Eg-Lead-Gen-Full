import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * One guard, five modules, and the one write a demo workspace is allowed.
 *
 * The demo workspace is read-only, but a module that writes its own statements does not pass through
 * the generic write path that enforces it. Each such module used to carry its own copy of the check;
 * this file proves the shared one refuses, that it does not refuse a real workspace, and that it does
 * not refuse a workspace row that does not exist yet - provisioning writes that row before any of
 * this runs, so a missing row must read as "not a demo one" rather than as a refusal.
 */

const recorded: Array<{ sql: string; params: unknown[] }> = [];
let demoWorkspace = false;
let missingWorkspace = false;

const pool = {
  query: async (sql: string, params?: unknown[]) => {
    recorded.push({ sql, params: params ?? [] });
    if (/^\s*select is_demo from crm\.workspaces/.test(sql)) {
      if (missingWorkspace) return { rows: [], rowCount: 0 };
      return { rows: [{ is_demo: demoWorkspace }], rowCount: 1 };
    }
    if (/^\s*insert into crm\.work_posts/.test(sql)) return { rows: [], rowCount: 1 };
    if (/^\s*select .*from crm\.work_skills/.test(sql)) return { rows: [], rowCount: 0 };
    if (/^\s*insert into crm\.solution_briefs/.test(sql)) {
      return {
        rows: [{
          id: 'brief-1',
          workspace_id: 'workspace-1',
          title: 'Demo brief',
          problem: '',
          proposed_solution: '',
          scope_included: '',
          scope_excluded: '',
          feasibility_verdict: 'unknown',
          feasibility_notes: '',
          status: 'draft',
          created_at: new Date(),
          updated_at: new Date(),
        }],
        rowCount: 1,
      };
    }
    return { rows: [], rowCount: 0 };
  },
  connect: async () => ({ query: pool.query, release: () => {} }),
};

vi.mock('./db.js', () => ({ getDbPool: () => pool }));

const { assertWritableWorkspace } = await import('./workspaceGuard.js');
const { channelFeedAdd } = await import('./channelFeeds.js');
const { workPostAdd } = await import('./workMatching.js');
const { solutionBriefSave } = await import('./solutions.js');

const user = { uid: 'workspace-1', email: 'owner@example.invalid', emailVerified: true };
const writeSql = () => recorded.filter((entry) => /^\s*(insert into|update|delete from) /i.test(entry.sql));

beforeEach(() => {
  recorded.length = 0;
  demoWorkspace = false;
  missingWorkspace = false;
});

describe('assertWritableWorkspace', () => {
  it('refuses a demo workspace with the code the API already answers', async () => {
    demoWorkspace = true;
    const refused = await assertWritableWorkspace('workspace-1');
    expect(refused?.status).toBe(403);
    expect((refused?.body as { code?: string }).code).toBe('DEMO_READ_ONLY');
  });

  it('allows a real workspace', async () => {
    expect(await assertWritableWorkspace('workspace-1')).toBeNull();
  });

  it('allows a workspace whose row does not exist yet, because provisioning writes it first', async () => {
    missingWorkspace = true;
    expect(await assertWritableWorkspace('new-workspace')).toBeNull();
  });
});

describe('every module that writes its own statements uses it', () => {
  it('refuses a channel feed add in a demo workspace, and writes nothing', async () => {
    demoWorkspace = true;
    const result = await channelFeedAdd(user, { channel: 'booking', listingName: 'Dahab', direction: 'in', icsUrl: 'https://example.invalid/cal.ics' });
    expect(result.status).toBe(403);
    expect(writeSql()).toEqual([]);
  });

  it('refuses a work post in a demo workspace, and writes nothing', async () => {
    demoWorkspace = true;
    const result = await workPostAdd(user, { title: 'A post', body: 'x'.repeat(40) });
    expect(result.status).toBe(403);
    expect(writeSql()).toEqual([]);
  });

  it('refuses a solution brief in a demo workspace, and writes nothing', async () => {
    demoWorkspace = true;
    const result = await solutionBriefSave(user, { title: 'Demo brief' });
    expect(result.status).toBe(403);
    expect(writeSql()).toEqual([]);
  });

  it('still writes in a real workspace - the guard is not a blanket refusal', async () => {
    const feed = await channelFeedAdd(user, {
      channel: 'booking',
      listingName: 'Dahab',
      direction: 'in',
      icsUrl: 'https://example.invalid/cal.ics',
    });
    expect(feed.status).toBe(200);
    expect(writeSql().some((entry) => /insert into crm\.channel_feeds/.test(entry.sql))).toBe(true);

    const post = await workPostAdd(user, { title: 'A real post', body: 'x'.repeat(40) });
    expect(post.status).toBe(200);
    expect(writeSql().some((entry) => /insert into crm\.work_posts/.test(entry.sql))).toBe(true);

    const brief = await solutionBriefSave(user, { title: 'A real brief' });
    expect(brief.status).toBe(200);
    expect(writeSql().some((entry) => /insert into crm\.solution_briefs/.test(entry.sql))).toBe(true);
  });
});
