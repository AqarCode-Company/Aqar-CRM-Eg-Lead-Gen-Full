// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import type { WorkflowInstance, WorkflowTemplate } from '../../../features/workflow/workflowService';

/**
 * The deliveries route.
 *
 * It reads two things that are not the same read: the playbooks, and one run by id. The assertions
 * follow that split - nothing is read signed out, the playbooks the API returned are what renders,
 * opening a run shows that run's stage and history, and an id the workspace does not have is said
 * next to the form instead of taking the page down.
 */

const auth = vi.hoisted(() => ({
  value: {
    authReady: true,
    authConfigured: true,
    user: { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' } as
      | { uid: string; email: string | null; displayName: string | null }
      | null,
  },
}));

const service = vi.hoisted(() => ({
  fetchDeliveryPlaybooks: vi.fn(),
  fetchDeliveryRun: vi.fn(),
  DeliveryNotFoundError: class DeliveryNotFoundError extends Error {},
}));

vi.mock('@aqar/auth', () => ({ useAuth: () => auth.value }));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => <p>sign-in-screen</p> }));
vi.mock('../../../features/workflow/workflowService', () => ({
  fetchDeliveryPlaybooks: (...args: unknown[]) => service.fetchDeliveryPlaybooks(...args),
  fetchDeliveryRun: (...args: unknown[]) => service.fetchDeliveryRun(...args),
  DeliveryNotFoundError: service.DeliveryNotFoundError,
}));

const { DeliveriesGate } = await import('./DeliveriesGate');

const playbooks: WorkflowTemplate[] = [
  {
    id: 'tpl-1',
    templateKey: 'hotel-onboarding',
    name: 'Hotel onboarding',
    description: 'Handover after a signed contract.',
    versions: [
      { id: 'v1', versionNo: 1, status: 'published', publishedAt: '2026-12-02T09:00:00.000Z' },
      { id: 'v2', versionNo: 2, status: 'draft', publishedAt: null },
    ],
  },
];

const run: WorkflowInstance = {
  id: 'run-9',
  title: 'Dahab onboarding',
  status: 'in_progress',
  currentStageName: 'Kickoff',
  startedAt: '2026-12-20T09:00:00.000Z',
  completedAt: null,
  pausedAt: null,
  runs: [{ runNo: 1, status: 'active', stageName: 'Kickoff', enteredAt: '2026-12-20T09:00:00.000Z', exitedAt: null, dueAt: null }],
  approvals: [{ id: 'ap-1', requestNo: 1, status: 'pending', requestedAt: '2026-12-21T09:00:00.000Z', decidedAt: null }],
};

function renderGate() {
  return render(
    <I18nProvider initialLocale="en">
      <DeliveriesGate />
    </I18nProvider>,
  );
}

beforeEach(() => {
  auth.value = {
    authReady: true,
    authConfigured: true,
    user: { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' },
  };
  service.fetchDeliveryPlaybooks.mockReset();
  service.fetchDeliveryRun.mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('the deliveries route', () => {
  it('reads nothing and shows the sign-in screen when signed out', async () => {
    auth.value = { ...auth.value, user: null };

    renderGate();

    expect(await screen.findByText('sign-in-screen')).toBeTruthy();
    expect(service.fetchDeliveryPlaybooks).not.toHaveBeenCalled();
    expect(service.fetchDeliveryRun).not.toHaveBeenCalled();
  });

  it('renders the published playbooks the API returned, with their version', async () => {
    service.fetchDeliveryPlaybooks.mockResolvedValue(playbooks);

    renderGate();

    expect(await screen.findByText('Hotel onboarding')).toBeTruthy();
    expect(screen.getByText(/v1 · published/)).toBeTruthy();
  });

  it('opens a run by id and renders its stage, history and approvals', async () => {
    service.fetchDeliveryPlaybooks.mockResolvedValue(playbooks);
    service.fetchDeliveryRun.mockResolvedValue(run);

    renderGate();

    const field = await screen.findByLabelText('Delivery run id');
    fireEvent.change(field, { target: { value: 'run-9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));

    await waitFor(() => expect(service.fetchDeliveryRun).toHaveBeenCalledWith('run-9'));
    expect(await screen.findByText('Kickoff')).toBeTruthy();
    expect(screen.getByText('in_progress')).toBeTruthy();
    expect(screen.getByText('1. Kickoff (active)')).toBeTruthy();
    expect(screen.getByText('#1 pending')).toBeTruthy();
  });

  it('says an unknown id next to the form instead of blanking the page', async () => {
    service.fetchDeliveryPlaybooks.mockResolvedValue(playbooks);
    service.fetchDeliveryRun.mockRejectedValue(new service.DeliveryNotFoundError('nope'));

    renderGate();

    const field = await screen.findByLabelText('Delivery run id');
    fireEvent.change(field, { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));

    expect(await screen.findByText(/No delivery run with id "nope"/)).toBeTruthy();
    // The playbooks are still on the page: a wrong id is not a page-level failure.
    expect(screen.getByText('Hotel onboarding')).toBeTruthy();
  });
});
