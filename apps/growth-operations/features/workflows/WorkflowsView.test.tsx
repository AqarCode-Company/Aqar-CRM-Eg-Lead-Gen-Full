import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', async (original) => ({ ...(await original<object>()), callApi }));

import { WorkflowsView } from './WorkflowsView';

const template = {
  id: 't1', templateKey: 'validate', name: 'Validation', description: null, createdAt: '2026-12-01',
  versions: [{ id: 'v1', versionNo: 1, status: 'published', createdAt: '2026-12-01', publishedAt: '2026-12-01' }],
};
const summary = {
  id: 'w1', title: 'Clinic demand', status: 'active', templateName: 'Validation', versionNo: 1, stageName: 'Collect evidence',
  startedAt: '2026-12-01T08:00:00Z', stageEnteredAt: '2026-12-02T08:00:00Z', dueAt: null, awaitingApproval: true,
};
const instance = {
  id: 'w1', title: 'Clinic demand', status: 'active', version: 4, templateVersionId: 'v1', startedAt: null, completedAt: null,
  currentStageName: 'Collect evidence', approvalRequired: false, isTerminal: false, inputSchema: {}, transitions: [], approvals: [],
  runs: [{ id: 'r1', stageKey: 'collect', stageName: 'Collect evidence', status: 'active', enteredAt: null, exitedAt: null }],
};
let answers: Record<string, unknown> = {};

beforeEach(() => {
  localStorage.clear();
  answers = {
    'workflow-template-list': { templates: [template] },
    'workflow-instance-page': { instances: [summary], hasMore: false },
    'workflow-instance-get': { instance },
  };
  callApi.mockReset().mockImplementation(async (action: string) => {
    if (answers[action] instanceof Error) throw answers[action];
    return answers[action];
  });
});
afterEach(cleanup);
const open = (locale: 'ar' | 'en' = 'en') =>
  render(<I18nProvider initialLocale={locale}><WorkflowsView timezone="Africa/Cairo" /></I18nProvider>);

describe('the workflows screen', () => {
  it('lists the workflows already started, and opens one', async () => {
    open();
    expect(await screen.findByText('Waiting for approval')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open: Clinic demand' }));
    expect(await screen.findByRole('heading', { name: 'Clinic demand' })).toBeTruthy();
    expect(callApi).toHaveBeenCalledWith('workflow-instance-get', { instanceId: 'w1' });
  });

  it('cancels only after the reader confirms, with the version that was read', async () => {
    answers['workflow-control'] = { instance: { ...instance, status: 'cancelled', runs: [] } };
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Open: Clinic demand' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel workflow' }));
    const dialog = await screen.findByRole('dialog');
    expect(callApi).not.toHaveBeenCalledWith('workflow-control', expect.anything());
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel workflow' }));
    await waitFor(() =>
      expect(callApi).toHaveBeenCalledWith('workflow-control', expect.objectContaining({ operation: 'cancel', expectedVersion: 4 })),
    );
    expect(await screen.findByText('Cancelled')).toBeTruthy();
  });

  it('keeps the screen and the typed title when a start is refused', async () => {
    answers['workflow-start'] = new Error('refused');
    open();
    const title = await screen.findByRole('textbox', { name: /Workflow title/ });
    fireEvent.change(title, { target: { value: 'New idea' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: /Workflow title/ }) as HTMLInputElement).value).toBe('New idea');
  });

  it('says the state in Arabic, not the stored word', async () => {
    open('ar');
    expect(await screen.findByText('شغال')).toBeTruthy();
    expect(screen.queryByText(/published|active/)).toBeNull();
  });
});
