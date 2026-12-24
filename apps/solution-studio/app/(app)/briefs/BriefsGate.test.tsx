// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import type { BriefDetail, SolutionBrief } from '../../../features/briefs/briefService';

/**
 * The brief workspace route.
 *
 * The assertions are about the writes: what the form sent, and that the screen re-read rather than
 * patching its own copy. A create that only redrew would pass a render assertion and leave the
 * database without the row - which is exactly the failure this test exists to make impossible.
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
  fetchBriefs: vi.fn(),
  fetchBrief: vi.fn(),
  saveBrief: vi.fn(),
  addRequirement: vi.fn(),
  addRisk: vi.fn(),
}));

vi.mock('@aqar/auth', () => ({ useAuth: () => auth.value }));
// The gate no longer renders the sign-in screen itself: a signed-out visitor is sent to the login
// route, so the mock throws the way next/navigation's redirect does, and the test proves the screen
// was never reached.
const nav = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));
vi.mock('next/navigation', () => ({ redirect: nav.redirect }));
vi.mock('../../../features/briefs/briefService', () => ({
  fetchBriefs: (...args: unknown[]) => service.fetchBriefs(...args),
  fetchBrief: (...args: unknown[]) => service.fetchBrief(...args),
  saveBrief: (...args: unknown[]) => service.saveBrief(...args),
  addRequirement: (...args: unknown[]) => service.addRequirement(...args),
  addRisk: (...args: unknown[]) => service.addRisk(...args),
}));

const { BriefsGate } = await import('./BriefsGate');

const brief: SolutionBrief = {
  id: 'brief-1',
  title: 'Hotel onboarding',
  problem: 'Handover is manual',
  proposedSolution: '',
  scopeIncluded: '',
  scopeExcluded: '',
  feasibilityVerdict: 'unknown',
  feasibilityNotes: '',
  status: 'draft',
  createdAt: '2026-12-24T00:00:00.000Z',
  updatedAt: '2026-12-24T00:00:00.000Z',
};

const detail: BriefDetail = {
  brief,
  requirements: [{ id: 'req-1', kind: 'functional', statement: 'A checklist per stay', priority: 'must', createdAt: '2026-12-24T00:00:00.000Z' }],
  risks: [],
};

function renderGate() {
  return render(
    <I18nProvider initialLocale="en">
      <BriefsGate />
    </I18nProvider>,
  );
}

beforeEach(() => {
  auth.value = {
    authReady: true,
    authConfigured: true,
    user: { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' },
  };
  service.fetchBriefs.mockReset().mockResolvedValue([brief]);
  service.fetchBrief.mockReset().mockResolvedValue(detail);
  service.saveBrief.mockReset();
  service.addRequirement.mockReset();
  service.addRisk.mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('the briefs route', () => {
  it('sends a signed-out visitor to the login route and reads nothing', () => {
    auth.value = { ...auth.value, user: null };

    expect(() => renderGate()).toThrow('redirect:/login');
    expect(nav.redirect).toHaveBeenCalledWith('/login');
    expect(service.fetchBriefs).not.toHaveBeenCalled();
  });

  it('creates a brief with what the form sent, then opens it from the database', async () => {
    service.saveBrief.mockResolvedValue(brief);

    renderGate();

    fireEvent.change(await screen.findByLabelText('Brief title'), { target: { value: 'Hotel onboarding' } });
    fireEvent.change(screen.getByLabelText('The problem'), { target: { value: 'Handover is manual' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create brief' }));

    await waitFor(() =>
      expect(service.saveBrief).toHaveBeenCalledWith({ title: 'Hotel onboarding', problem: 'Handover is manual' }),
    );
    // The screen re-reads: the list again, and the new brief by its own id.
    await waitFor(() => expect(service.fetchBrief).toHaveBeenCalledWith('brief-1'));
    expect(await screen.findByText('A checklist per stay')).toBeTruthy();
  });

  it('adds a requirement against the open brief and re-reads it', async () => {
    service.addRequirement.mockResolvedValue(detail.requirements[0]);

    renderGate();

    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    await screen.findByText('A checklist per stay');
    service.fetchBrief.mockClear();

    fireEvent.change(screen.getByLabelText('Requirement'), { target: { value: 'A checklist per stay' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add requirement' }));

    await waitFor(() =>
      expect(service.addRequirement).toHaveBeenCalledWith({
        briefId: 'brief-1',
        statement: 'A checklist per stay',
        kind: 'functional',
        priority: 'should',
      }),
    );
    await waitFor(() => expect(service.fetchBrief).toHaveBeenCalledWith('brief-1'));
  });

  it('drops the previous account rows when the session changes, and ignores a late response', async () => {
    const view = renderGate();
    await screen.findByText('Hotel onboarding');

    // Open A's brief with the response held back, so it lands after the switch.
    let resolveDetail: ((value: BriefDetail) => void) | undefined;
    service.fetchBrief.mockReturnValueOnce(
      new Promise<BriefDetail>((resolve) => {
        resolveDetail = resolve;
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));

    // B's list read is held back too, so the switch is observed while B is still loading rather
    // than after its empty list has already replaced A's rows.
    let resolveList: ((value: SolutionBrief[]) => void) | undefined;
    service.fetchBriefs.mockReturnValueOnce(
      new Promise<SolutionBrief[]>((resolve) => {
        resolveList = resolve;
      }),
    );

    // Switch the session to another account.
    auth.value = {
      authReady: true,
      authConfigured: true,
      user: { uid: 'owner-2', email: 'second@aqar.dev', displayName: 'Second' },
    };
    view.rerender(
      <I18nProvider initialLocale="en">
        <BriefsGate />
      </I18nProvider>,
    );

    // A's brief is gone rather than left on screen while B's read is in flight.
    await waitFor(() => expect(screen.queryByText('Hotel onboarding')).toBeNull());

    // B's empty list lands.
    await act(async () => {
      resolveList?.([]);
    });
    expect(await screen.findByText(/No brief yet/)).toBeTruthy();

    // A's detail lands now, and it must not render into B's session: neither the brief nor the
    // requirement rows that came with it.
    await act(async () => {
      resolveDetail?.(detail);
    });
    expect(screen.queryByText('A checklist per stay')).toBeNull();
    expect(screen.queryByText('Handover is manual')).toBeNull();
    expect(service.fetchBriefs).toHaveBeenCalledTimes(2);
  });
});
