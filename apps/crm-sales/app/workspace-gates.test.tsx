import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentType } from 'react';

/**
 * What every CRM gate owes its view: the workspace's own timezone, and a refresh when quick add
 * saves a record. Both used to be constants ('Africa/Cairo' and 0), which nothing on the screen gave
 * away.
 */
const mocks = vi.hoisted(() => ({
  fetchWorkspaceTimezone: vi.fn(),
  fetchReferenceData: vi.fn(),
  dataVersion: 0,
  uid: 'ws-1',
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ id: 'cmp_1' }),
}));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ authReady: true, user: { uid: mocks.uid } }) }));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => <p>Sign in</p> }));
vi.mock('@aqar/ui/primitives', () => ({
  ErrorState: ({ message, onRetry }: { message: string; onRetry: () => void }) => (
    <div><p>{message}</p><button type="button" onClick={onRetry}>Retry</button></div>
  ),
  LoadingState: () => <p>Loading</p>,
}));
vi.mock('./quick-add', () => ({ useQuickAdd: () => ({ openQuickAdd: vi.fn(), dataVersion: mocks.dataVersion }) }));
vi.mock('../features/crm/crmService', () => ({ fetchReferenceData: mocks.fetchReferenceData }));
vi.mock('../features/crm/workspaceService', () => ({ fetchWorkspaceTimezone: mocks.fetchWorkspaceTimezone }));

const view = vi.hoisted(() => ({
  stub: ({ timezone, refreshTick }: { timezone?: string; refreshTick: number }) => (
    <p>{`zone:${timezone ?? 'none'} tick:${refreshTick}`}</p>
  ),
}));
vi.mock('../features/dashboard/DashboardView', () => ({ DashboardView: view.stub }));
vi.mock('../features/companies/CompaniesView', () => ({ CompaniesView: view.stub }));
vi.mock('../features/companies/CompanyDetailView', () => ({ CompanyDetailView: view.stub }));
vi.mock('../features/contacts/ContactsView', () => ({ ContactsView: view.stub }));
vi.mock('../features/opportunities/OpportunitiesView', () => ({ OpportunitiesView: view.stub }));

import { DashboardGate } from './DashboardGate';
import { CompaniesGate } from './(app)/companies/CompaniesGate';
import { CompanyDetailGate } from './(app)/companies/[id]/CompanyDetailGate';
import { ContactsGate } from './(app)/contacts/ContactsGate';
import { OpportunitiesGate } from './(app)/opportunities/OpportunitiesGate';

const DATED: Array<[string, ComponentType]> = [
  ['dashboard', DashboardGate],
  ['companies', CompaniesGate],
  ['company detail', CompanyDetailGate],
];
const ALL: Array<[string, ComponentType]> = [
  ...DATED,
  ['contacts', ContactsGate],
  ['opportunities', OpportunitiesGate],
];

beforeEach(() => {
  mocks.fetchWorkspaceTimezone.mockReset().mockResolvedValue('Asia/Dubai');
  mocks.fetchReferenceData.mockReset().mockResolvedValue({});
  mocks.dataVersion = 0;
  mocks.uid = 'ws-1';
});
afterEach(cleanup);

describe('the workspace timezone', () => {
  it.each(DATED)('reaches the %s view', async (_name, Gate) => {
    render(<Gate />);
    expect(await screen.findByText('zone:Asia/Dubai tick:0')).toBeTruthy();
    expect(mocks.fetchWorkspaceTimezone).toHaveBeenCalledWith('ws-1');
  });

  it('shows a retryable error instead of guessing a zone when the read fails', async () => {
    mocks.fetchWorkspaceTimezone.mockRejectedValueOnce(new Error('offline'));
    render(<DashboardGate />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('zone:Asia/Dubai tick:0')).toBeTruthy();
  });

  it("never hands the view the previous account's zone", async () => {
    const { rerender } = render(<DashboardGate />);
    await screen.findByText('zone:Asia/Dubai tick:0');

    let answer: (zone: string) => void = () => {};
    mocks.fetchWorkspaceTimezone.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    mocks.uid = 'ws-2';
    rerender(<DashboardGate />);
    expect(screen.queryByText(/zone:Asia\/Dubai/)).toBeNull();

    answer('Europe/London');
    expect(await screen.findByText('zone:Europe/London tick:0')).toBeTruthy();
  });
});

describe('a record saved through quick add', () => {
  it.each(ALL)('refreshes the %s view', async (_name, Gate) => {
    const { rerender } = render(<Gate />);
    await screen.findByText(/tick:0$/);
    mocks.dataVersion = 1;
    rerender(<Gate />);
    expect(screen.getByText(/tick:1$/)).toBeTruthy();
  });
});
