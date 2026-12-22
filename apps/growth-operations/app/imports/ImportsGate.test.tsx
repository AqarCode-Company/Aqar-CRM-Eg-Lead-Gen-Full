// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The imports gate has to tell the rest of the app that something changed.
 *
 * It used to pass `onDataChanged={() => {}}`, so a finished import or a completed undo updated the
 * database and left the reference bundle this gate loaded sitting stale behind it. The gate now
 * re-reads that bundle, and this test drives the callback the view fires to prove the read happens
 * again rather than being swallowed.
 */
const fetchReferenceData = vi.hoisted(() => vi.fn());

vi.mock('../providers', () => ({ Providers: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ authReady: true, user: { uid: 'u1' } }) }));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => <p>sign in</p> }));
vi.mock('@aqar/shared-utils', () => ({ formatAppError: (error: unknown) => String(error) }));
vi.mock('@aqar/ui/primitives', () => ({
  LoadingState: () => <p>loading</p>,
  ErrorState: ({ message }: { message: string }) => <p>{message}</p>,
}));
vi.mock('../../features/crm/crmService', () => ({ fetchReferenceData: (...args: unknown[]) => fetchReferenceData(...args) }));
vi.mock('../../features/imports/ImportsView', () => ({
  ImportsView: ({ onDataChanged }: { onDataChanged: () => void }) => (
    <button type="button" onClick={onDataChanged}>
      imported
    </button>
  ),
}));

const { ImportsGate } = await import('./ImportsGate');

const bundle = { countries: [], sectors: [], regions: [], stages: [] };

afterEach(() => {
  cleanup();
  fetchReferenceData.mockReset();
});

describe('the imports gate', () => {
  it('re-reads the reference bundle when the view reports a change', async () => {
    fetchReferenceData.mockResolvedValue(bundle);

    render(<ImportsGate />);
    await waitFor(() => expect(fetchReferenceData).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByText('imported'));

    await waitFor(() => expect(fetchReferenceData).toHaveBeenCalledTimes(2));
  });
});
