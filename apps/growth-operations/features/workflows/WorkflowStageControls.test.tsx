import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import type { WorkflowInstance } from './workflowService';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', async (original) => ({ ...(await original<object>()), callApi }));

import { WorkflowStageControls } from './WorkflowStageControls';

function instance(over: Partial<WorkflowInstance> = {}): WorkflowInstance {
  return {
    id: 'w1', title: 'Demand', status: 'active', templateVersionId: 'v1', startedAt: null, completedAt: null,
    version: 3, currentStageName: 'Collect evidence', approvalRequired: false, isTerminal: false,
    inputSchema: {
      evidence_summary: { type: 'string', required: true, maxLength: 3000 },
      interviews: { type: 'number' },
      region: { type: 'string', maxLength: 80 },
    },
    runs: [{ id: 'r1', stageKey: 'collect-evidence', stageName: 'Collect evidence', status: 'active', enteredAt: null, exitedAt: null }],
    transitions: [{ key: 'evidence-collected', targetName: 'Review evidence', requiredInputs: ['region'] }],
    approvals: [],
    ...over,
  };
}

const show = (value: WorkflowInstance, onChange = vi.fn()) => {
  render(<I18nProvider initialLocale="en"><WorkflowStageControls instance={value} onChange={onChange} /></I18nProvider>);
  return onChange;
};

describe('the controls of a workflow stage', () => {
  beforeEach(() => { localStorage.clear(); callApi.mockReset(); });
  afterEach(cleanup);

  it('names the missing inputs, including the ones only the transition requires, and sends nothing', () => {
    show(instance());
    fireEvent.click(screen.getByRole('button', { name: 'Move to Review evidence' }));
    expect(screen.getAllByText('This field is required.')).toHaveLength(2);
    expect(callApi).not.toHaveBeenCalled();
  });

  it('refuses text in a number field', () => {
    show(instance({ inputSchema: { interviews: { type: 'number' } }, transitions: [{ key: 'go', targetName: 'Next', requiredInputs: [] }] }));
    fireEvent.change(screen.getByRole('textbox', { name: 'interviews' }), { target: { value: 'five' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move to Next' }));
    expect(screen.getByText('Enter a valid number.')).toBeTruthy();
    expect(callApi).not.toHaveBeenCalled();
  });

  it('sends each input in the type the template defines', async () => {
    const next = instance({ version: 4 });
    callApi.mockResolvedValue({ instance: next });
    const onChange = show(instance());
    fireEvent.change(screen.getByRole('textbox', { name: /evidence summary/ }), { target: { value: 'Five interviews' } });
    fireEvent.change(screen.getByRole('textbox', { name: /interviews/ }), { target: { value: '5' } });
    fireEvent.change(screen.getByRole('textbox', { name: /region/ }), { target: { value: 'Giza' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move to Review evidence' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(next));
    expect(callApi).toHaveBeenCalledWith('workflow-transition', expect.objectContaining({
      instanceId: 'w1', expectedVersion: 3, transitionKey: 'evidence-collected',
      inputs: { evidence_summary: 'Five interviews', interviews: 5, region: 'Giza' },
    }));
  });

  it('starts from the inputs already saved for the active run', () => {
    const [run] = instance().runs ?? [];
    show(instance({ runs: [{ ...run!, inputData: { evidence_summary: 'Saved earlier' } }] }));
    expect((screen.getByRole('textbox', { name: /evidence summary/ }) as HTMLTextAreaElement).value).toBe('Saved earlier');
  });

  it('holds the move until this run is approved, ignoring an approval from another run', () => {
    show(instance({ approvalRequired: true, approvals: [{ id: 'a0', status: 'approved', stageRunId: 'r0' }] }));
    expect((screen.getByRole('button', { name: 'Move to Review evidence' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Request approval' })).toBeTruthy();
  });

  it('sends the decision on the pending request', async () => {
    callApi.mockResolvedValue({ instance: instance() });
    show(instance({ approvalRequired: true, approvals: [{ id: 'a1', status: 'pending', stageRunId: 'r1' }] }));
    expect(screen.queryByRole('button', { name: 'Request approval' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(callApi).toHaveBeenCalledWith('workflow-approval-decide', expect.objectContaining({ approvalId: 'a1', decision: 'approved' })));
  });

  it('offers completion only at the terminal stage', () => {
    show(instance({ isTerminal: true, transitions: [] }));
    expect(screen.getByRole('button', { name: 'Complete the workflow' })).toBeTruthy();
    cleanup();
    show(instance());
    expect(screen.queryByRole('button', { name: 'Complete the workflow' })).toBeNull();
  });
});
