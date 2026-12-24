import { describe, expect, it, vi } from 'vitest';

/**
 * Every module that writes its own statements goes through the one guard.
 *
 * The guard's own test proves what it answers. It cannot prove that a module asks it, because the
 * copy each module used to carry answered exactly the same way - so a module that quietly kept its
 * copy would still pass every refusal test. This file mocks the guard and asks a different
 * question: does the write actually call it? Put a local copy back in any of these modules and the
 * matching test below fails by name, which is the proof the shared guard is in the path rather than
 * merely correct.
 */
const assertWritableWorkspace = vi.fn(async () => ({
  status: 403,
  body: { error: 'This is a demo workspace: it can be read but not changed.', code: 'DEMO_READ_ONLY' },
}));

vi.mock('./workspaceGuard.js', () => ({ assertWritableWorkspace, DEMO_READ_ONLY: { status: 403, body: {} } }));
vi.mock('./db.js', () => ({ getDbPool: () => ({ query: async () => ({ rows: [], rowCount: 0 }), connect: async () => ({ query: async () => ({ rows: [], rowCount: 0 }), release: () => {} }) }) }));

const { channelFeedAdd } = await import('./channelFeeds.js');
const { workPostAdd } = await import('./workMatching.js');
const { solutionBriefSave } = await import('./solutions.js');
const { deliveryProjectSave } = await import('./delivery.js');

const user = { uid: 'workspace-1', email: 'owner@example.invalid', emailVerified: true };

describe('every self-writing module asks the shared demo guard', () => {
  it('channel feeds', async () => {
    assertWritableWorkspace.mockClear();
    const result = await channelFeedAdd(user, { name: 'feed', url: 'https://example.invalid/feed.xml' } as never);
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
    expect(result.status).toBe(403);
  });

  it('work matching', async () => {
    assertWritableWorkspace.mockClear();
    const result = await workPostAdd(user, { title: 'post', body: 'text', skills: [] } as never);
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
    expect(result.status).toBe(403);
  });

  it('solutions', async () => {
    assertWritableWorkspace.mockClear();
    const result = await solutionBriefSave(user, { title: 'brief' } as never);
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
    expect(result.status).toBe(403);
  });

  it('delivery', async () => {
    assertWritableWorkspace.mockClear();
    const result = await deliveryProjectSave(user, { name: 'project', client: 'client' } as never);
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
    expect(result.status).toBe(403);
  });
});
