import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock('./db.js', () => ({
  getDbPool: () => ({ query }),
}));

import { publishDueAcrossWorkspaces, publishPost } from './socialPublish.js';
import type { AuthUser } from './db.js';

const owner: AuthUser = {
  uid: 'workspace-a',
  email: 'owner@example.test',
  emailVerified: true,
};

function publishablePost(overrides: Record<string, unknown> = {}) {
  return {
    id: 'claim-race-post',
    calendar_id: 'calendar-a',
    account_id: 'account-a',
    position: 1,
    slot_date: '2026-12-19',
    slot_time: '10:00',
    format: 'text',
    pillar: 'education',
    pain_key: null,
    audience: 'owner',
    headline: 'A post',
    caption: 'Ready to publish',
    hashtags: null,
    design_brief: {},
    video_brief: {},
    media_url: null,
    status: 'scheduled',
    edited: false,
    approved_at: new Date('2026-12-18T10:00:00.000Z'),
    scheduled_at: new Date(Date.now() - 60_000),
    published_at: null,
    external_id: null,
    error: null,
    row_version: '123456',
    platform: 'facebook_page',
    page_id: 'page-a',
    external_account_id: 'external-account-a',
    ...overrides,
  };
}

describe('social publishing claims', () => {
  beforeEach(() => {
    query.mockReset();
  });

  it('skips posts rejected or rescheduled after the cron due-list was read', async () => {
    const posts = {
      'rejected-post': publishablePost({ id: 'rejected-post', status: 'rejected' }),
      'rescheduled-post': publishablePost({
        id: 'rescheduled-post',
        scheduled_at: new Date(Date.now() + 60 * 60_000),
      }),
      'claim-race-post': publishablePost({ id: 'claim-race-post' }),
    };

    query.mockImplementation(async (sql: string, params: unknown[] = []) => {
      // The demo guard reads the workspace row before the publisher touches a post; a real workspace
      // answers with no demo row, so the write proceeds.
      if (sql.includes('select is_demo from crm.workspaces')) return { rows: [], rowCount: 0 };
      if (sql.includes('select id, workspace_id from crm.social_posts')) {
        return {
          rows: [
            { id: 'rejected-post', workspace_id: owner.uid },
            { id: 'rescheduled-post', workspace_id: owner.uid },
            { id: 'claim-race-post', workspace_id: owner.uid },
            { id: 'missing-account-post', workspace_id: owner.uid },
          ],
          rowCount: 4,
        };
      }
      if (sql.includes('from crm.social_posts p join crm.social_accounts')) {
        const post = posts[String(params[0])];
        return post ? { rows: [post], rowCount: 1 } : { rows: [], rowCount: 0 };
      }
      if (sql.includes("set status = 'failed'")) {
        return { rows: [{ id: params[0] }], rowCount: 1 };
      }
      if (sql.includes("set status = 'publishing'")) {
        // Simulate another actor winning the atomic claim after the row was reloaded.
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('count(*)::int count from crm.social_posts')) {
        return { rows: [{ count: 1 }], rowCount: 1 };
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    });

    const fetcher = vi.fn() as unknown as typeof fetch;
    const result = await publishDueAcrossWorkspaces(fetcher);

    expect(result).toEqual({
      published: [],
      failed: [{ id: 'missing-account-post', error: 'The post or connected account no longer exists.' }],
      stillScheduled: 1,
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("status = $3 and xmin::text = $4"),
      expect.arrayContaining(['claim-race-post', owner.uid, 'scheduled', '123456', true]),
    );
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('does not publish manually when another actor changes the post before claim', async () => {
    const post = publishablePost({ status: 'approved' });
    query.mockImplementation(async (sql: string) => {
      // The demo guard reads the workspace row first; a real workspace answers with no demo row.
      if (sql.includes('select is_demo from crm.workspaces')) return { rows: [], rowCount: 0 };
      if (sql.includes('from crm.social_posts p join crm.social_accounts')) {
        return { rows: [post], rowCount: 1 };
      }
      if (sql.includes("set status = 'publishing'")) {
        return { rows: [], rowCount: 0 };
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    });

    const fetcher = vi.fn() as unknown as typeof fetch;
    const result = await publishPost(owner, { id: post.id }, fetcher);

    expect(result).toMatchObject({ status: 409, body: { code: 'publish_race' } });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
