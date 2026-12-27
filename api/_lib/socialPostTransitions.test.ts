import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock('./db.js', () => ({
  getDbPool: () => ({ query }),
}));
vi.mock('./openrouter.js', () => ({ chatCompletion: vi.fn() }));
vi.mock('./assistant.js', () => ({ resolveModelForCall: vi.fn() }));
vi.mock('./socialPlan.js', () => ({ buildMonthPlan: vi.fn(), monthStart: vi.fn() }));
vi.mock('./socialMarket.js', () => ({ marketEntry: vi.fn(() => null) }));
vi.mock('./socialContent.js', () => ({ buildPostPrompt: vi.fn(), parsePostDraft: vi.fn() }));
vi.mock('./socialAccounts.js', () => ({
  asRecord: (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value : {},
  num: (value: unknown) => typeof value === 'number' ? value : null,
  text: (value: unknown, max = 200) => typeof value === 'string' ? value.trim().slice(0, max) : '',
}));

import { approvePosts, rejectPost, schedulePost, updatePost } from './social.js';
import type { AuthUser } from './db.js';

const owner: AuthUser = {
  uid: 'workspace-a',
  email: 'owner@example.test',
  emailVerified: true,
};

function post(overrides: Record<string, unknown> = {}) {
  return {
    id: 'post-a',
    calendar_id: 'calendar-a',
    account_id: 'account-a',
    position: 1,
    slot_date: '2026-12-19',
    slot_time: '10:00',
    format: 'text',
    pillar: 'education',
    pain_key: null,
    audience: 'owner',
    headline: 'Headline',
    caption: 'Caption',
    hashtags: null,
    design_brief: {},
    video_brief: {},
    media_url: null,
    status: 'scheduled',
    edited: false,
    approved_at: null,
    scheduled_at: new Date(Date.now() + 60_000),
    published_at: null,
    external_id: null,
    error: null,
    row_version: '123',
    ...overrides,
  };
}

describe('scheduling a post', () => {
  beforeEach(() => query.mockReset());

  it('uses the offset the screen sends, which is a number', async () => {
    query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ ...post({ status: 'approved' }), timezone: 'Asia/Riyadh' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ id: 'post-a' }], rowCount: 1 });

    const result = await schedulePost(owner, { id: 'post-a', offsetMinutes: 180 });

    expect(result).toMatchObject({ status: 200, body: { scheduled: true, at: '2026-12-19T07:00:00.000Z' } });
  });
});

describe('social post state transitions during publishing', () => {
  beforeEach(() => query.mockReset());

  it('does not edit a post after a publisher has claimed it', async () => {
    // The demo guard reads the workspace row before the handler touches a post. That is one query
    // more than these cases used to see, so every index below counts past it.
    query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    query.mockResolvedValueOnce({ rows: [post({ status: 'publishing' })], rowCount: 1 });

    const result = await updatePost(owner, { id: 'post-a', caption: 'Changed' });

    expect(result).toMatchObject({ status: 409, body: { code: 'publishing' } });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('rejects a stale edit if the publisher claims the row after it was loaded', async () => {
    // The demo guard reads the workspace row before the handler touches a post. That is one query
    // more than these cases used to see, so every index below counts past it.
    query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    query
      .mockResolvedValueOnce({ rows: [post()], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const result = await updatePost(owner, { id: 'post-a', caption: 'Changed' });

    expect(result).toMatchObject({ status: 409, body: { code: 'post_changed' } });
    expect(query.mock.calls[2][0]).toContain("status not in ('publishing', 'published')");
    expect(query.mock.calls[2][0]).toContain('xmin::text = $11');
  });

  it('refuses to approve a post already in the publishing state', async () => {
    // The demo guard reads the workspace row before the handler touches a post. That is one query
    // more than these cases used to see, so every index below counts past it.
    query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    query.mockResolvedValueOnce({ rows: [post({ status: 'publishing' })], rowCount: 1 });

    const result = await approvePosts(owner, { id: 'post-a' });

    expect(result).toMatchObject({
      status: 200,
      body: { approved: [], refused: [{ id: 'post-a', reason: 'publishing' }], count: 0 },
    });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('uses status and row-version predicates when approving', async () => {
    // The demo guard reads the workspace row before the handler touches a post. That is one query
    // more than these cases used to see, so every index below counts past it.
    query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    query
      .mockResolvedValueOnce({ rows: [post({ status: 'draft' })], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const result = await approvePosts(owner, { id: 'post-a' });

    expect(result).toMatchObject({
      status: 200,
      body: { approved: [], refused: [{ id: 'post-a', reason: 'state_changed' }], count: 0 },
    });
    expect(query.mock.calls[2][0]).toContain("status in ('draft', 'in_review')");
    expect(query.mock.calls[2][0]).toContain('xmin::text = $4');
  });

  it('cannot reject a post once the publisher has claimed it', async () => {
    // The demo guard reads the workspace row before the handler touches a post. That is one query
    // more than these cases used to see, so every index below counts past it.
    query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const result = await rejectPost(owner, { id: 'post-a', reason: 'cancelled' });

    expect(result).toMatchObject({ status: 409, body: { code: 'not_rejected' } });
    expect(query.mock.calls[1][0]).toContain("status in ('draft', 'in_review', 'approved', 'scheduled')");
    expect(query.mock.calls[1][0]).toContain('returning id');
  });
});
