import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsGate } from './SettingsGate';

const mocks = vi.hoisted(() => ({
  ensureWorkspaceAndSeed: vi.fn(),
  user: {
    uid: 'user-1',
    email: 'owner@example.com',
    displayName: 'Ada Lovelace',
  },
}));

vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ authReady: true, user: mocks.user }),
}));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => null }));
vi.mock('../../../features/crm/seedService', () => ({
  ensureWorkspaceAndSeed: mocks.ensureWorkspaceAndSeed,
}));
vi.mock('../../../features/crm/crmService', () => ({
  fetchReferenceData: vi.fn().mockResolvedValue({}),
}));
vi.mock('../../../features/settings/SettingsView', () => ({
  SettingsView: () => <div data-testid="settings-view" />,
}));

describe('SettingsGate', () => {
  beforeEach(() => {
    mocks.ensureWorkspaceAndSeed.mockReset().mockResolvedValue({ id: 'user-1' });
  });

  it('passes the authenticated display name when seeding the workspace', async () => {
    render(<SettingsGate />);

    await waitFor(() => {
      expect(mocks.ensureWorkspaceAndSeed).toHaveBeenCalledWith(
        'user-1',
        'owner@example.com',
        'Ada Lovelace',
      );
    });
  });
});
