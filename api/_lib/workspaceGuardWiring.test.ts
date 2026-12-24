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
const { ideaSave } = await import('./ideas.js');
const { saveCampaign } = await import('./campaigns.js');
const { createExtractionJob } = await import('./jobs.js');
const { logComms } = await import('./comms.js');
const { syncTemplates } = await import('./messageTemplates.js');
const { updateAssistantSettings } = await import('./assistant.js');
const { saveSkill } = await import('./assistantSkills.js');
const { evalStart } = await import('./assistantEval.js');
const { handleChatbotAction } = await import('./chatbotAdmin.js');
const { handleWorkflowAction } = await import('./workflows.js');

const refused = (result: { status: number }) => expect(result.status).toBe(403);
const { createCalendar } = await import('./social.js');
const { saveReplyDraft } = await import('./socialInbox.js');
const { saveSocialAccount } = await import('./socialAccounts.js');
const { publishPost } = await import('./socialPublish.js');
const { commercialProposalSave } = await import('./commercialProposals.js');
const { prospectSetStage } = await import('./prospects.js');



describe('every self-writing module asks the shared demo guard', () => {
  it('channel feeds', async () => {
    assertWritableWorkspace.mockClear();
    const result = await channelFeedAdd(user, { name: 'feed', url: 'https://example.invalid/feed.xml' } as never);
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
    expect(result.status).toBe(403);
  });

  it('prospects', async () => {
    assertWritableWorkspace.mockClear();
    const result = await prospectSetStage(user, { companyId: 'company-1', stageCode: 'contacted' } as never);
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

  it('ideas', async () => {
    assertWritableWorkspace.mockClear();
    refused(await ideaSave(user, { title: 'idea' } as never));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('campaigns', async () => {
    assertWritableWorkspace.mockClear();
    refused(await saveCampaign(user, { name: 'campaign' } as never));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('jobs', async () => {
    assertWritableWorkspace.mockClear();
    refused(await createExtractionJob(user, { source: 'upload' } as never));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('comms', async () => {
    assertWritableWorkspace.mockClear();
    refused(await logComms(user, { channel: 'email', direction: 'out', body: 'hi' } as never));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('message templates', async () => {
    assertWritableWorkspace.mockClear();
    refused(await syncTemplates(user));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('assistant settings', async () => {
    assertWritableWorkspace.mockClear();
    refused(await updateAssistantSettings(user, { enabled: true } as never));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('assistant skills', async () => {
    assertWritableWorkspace.mockClear();
    refused(await saveSkill(user, { name: 'skill' } as never));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('assistant eval', async () => {
    assertWritableWorkspace.mockClear();
    refused(await evalStart(user, { suite: 'default' } as never));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('chatbot staff send, which reaches a real person', async () => {
    assertWritableWorkspace.mockClear();
    refused(await handleChatbotAction(user, 'chatbot-staff-send', { threadId: 't', body: 'hi' }, vi.fn() as unknown as typeof fetch));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('workflows', async () => {
    assertWritableWorkspace.mockClear();
    refused(await handleWorkflowAction({} as never, 'workspace-1', 'workflow-start', {} as never));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('social calendars', async () => {
    assertWritableWorkspace.mockClear();
    refused(await createCalendar(user, { accountId: 'account-1', month: '2026-12' } as never));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('social inbox drafts', async () => {
    assertWritableWorkspace.mockClear();
    refused(await saveReplyDraft(user, { id: 'reply-1', body: 'hi' } as never));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('social accounts', async () => {
    assertWritableWorkspace.mockClear();
    refused(await saveSocialAccount(user, { platform: 'instagram_business', displayName: 'page' } as never));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('social publishing', async () => {
    assertWritableWorkspace.mockClear();
    refused(await publishPost(user, { id: 'post-1' }, vi.fn() as unknown as typeof fetch));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });

  it('commercial proposals', async () => {
    assertWritableWorkspace.mockClear();
    refused(await commercialProposalSave(user, { clientName: 'client', tierId: 'start' } as never));
    expect(assertWritableWorkspace).toHaveBeenCalledWith('workspace-1');
  });
});
