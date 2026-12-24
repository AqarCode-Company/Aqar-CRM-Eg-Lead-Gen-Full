// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import type { WorkflowTemplate } from '../../../features/workflow/workflowService';

/**
 * The solutions route.
 *
 * The assertions are about the read and about what reaches the page: that nothing is read before
 * there is a session, that the catalogue the API returned is what renders - including a template
 * with no versions, which is the state a freshly created template is in - and that a failed read is
 * visible and retryable rather than an empty catalogue.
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

const service = vi.hoisted(() => ({ fetchWorkflowTemplates: vi.fn() }));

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
vi.mock('../../../features/workflow/workflowService', () => ({
  fetchWorkflowTemplates: (...args: unknown[]) => service.fetchWorkflowTemplates(...args),
}));

const { SolutionsGate } = await import('./SolutionsGate');

const templates: WorkflowTemplate[] = [
  {
    id: 'tpl-1',
    templateKey: 'hotel-onboarding',
    name: 'Hotel onboarding',
    description: 'Handover to the client after a signed contract.',
    createdAt: '2026-12-01T09:00:00.000Z',
    versions: [
      { id: 'v2', versionNo: 2, status: 'draft', createdAt: '2026-12-10T09:00:00.000Z', publishedAt: null },
      { id: 'v1', versionNo: 1, status: 'published', createdAt: '2026-12-01T09:00:00.000Z', publishedAt: '2026-12-02T09:00:00.000Z' },
    ],
  },
  {
    id: 'tpl-2',
    templateKey: 'empty-shape',
    name: 'Empty shape',
    description: '',
    createdAt: '2026-12-11T09:00:00.000Z',
    versions: [],
  },
];

function renderGate() {
  return render(
    <I18nProvider initialLocale="en">
      <SolutionsGate />
    </I18nProvider>,
  );
}

beforeEach(() => {
  auth.value = {
    authReady: true,
    authConfigured: true,
    user: { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' },
  };
  service.fetchWorkflowTemplates.mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('the solutions route', () => {
  it('sends a signed-out visitor to the login route and reads nothing', () => {
    auth.value = { ...auth.value, user: null };

    expect(() => renderGate()).toThrow('redirect:/login');
    expect(nav.redirect).toHaveBeenCalledWith('/login');
    expect(service.fetchWorkflowTemplates).not.toHaveBeenCalled();
  });

  it('renders every template the API returned, with its version state', async () => {
    service.fetchWorkflowTemplates.mockResolvedValue(templates);

    renderGate();

    expect(await screen.findByText('Hotel onboarding')).toBeTruthy();
    expect(screen.getByText('hotel-onboarding')).toBeTruthy();
    // The published version and the newer draft are both named, in version order.
    expect(screen.getByText(/v1 published/)).toBeTruthy();
    expect(screen.getByText(/v2 draft/)).toBeTruthy();
    // A template with no versions says so instead of rendering an empty line.
    expect(screen.getByText('Empty shape')).toBeTruthy();
    expect(screen.getByText('No version yet')).toBeTruthy();
    expect(screen.getByText('2 templates · 1 published')).toBeTruthy();
  });

  it('shows the empty state, not a blank page, when the workspace has no templates', async () => {
    service.fetchWorkflowTemplates.mockResolvedValue([]);

    renderGate();

    expect(await screen.findByText(/no solution templates yet/i)).toBeTruthy();
  });

  it('shows the read failure and reads again when the retry is pressed', async () => {
    service.fetchWorkflowTemplates.mockRejectedValueOnce(new Error('workflow read failed')).mockResolvedValue(templates);

    renderGate();

    const retry = await screen.findByRole('button', { name: 'Retry' });
    fireEvent.click(retry);

    await waitFor(() => expect(service.fetchWorkflowTemplates).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Hotel onboarding')).toBeTruthy();
  });

  it('drops the previous account catalogue when the session changes', async () => {
    service.fetchWorkflowTemplates.mockResolvedValue(templates);

    const view = renderGate();
    await screen.findByText('Hotel onboarding');

    // B's read is held back, so the switch is observed while B is still loading.
    let resolveList: ((value: WorkflowTemplate[]) => void) | undefined;
    service.fetchWorkflowTemplates.mockReturnValueOnce(
      new Promise<WorkflowTemplate[]>((resolve) => {
        resolveList = resolve;
      }),
    );

    auth.value = {
      authReady: true,
      authConfigured: true,
      user: { uid: 'owner-2', email: 'second@aqar.dev', displayName: 'Second' },
    };
    view.rerender(
      <I18nProvider initialLocale="en">
        <SolutionsGate />
      </I18nProvider>,
    );

    // A's catalogue is gone rather than left on screen while B's read is in flight.
    await waitFor(() => expect(screen.queryByText('Hotel onboarding')).toBeNull());
    expect(screen.queryByText('hotel-onboarding')).toBeNull();

    // B's own, empty catalogue is what renders when its read lands.
    await act(async () => {
      resolveList?.([]);
    });
    expect(await screen.findByText(/no solution templates yet/i)).toBeTruthy();
  });
});
