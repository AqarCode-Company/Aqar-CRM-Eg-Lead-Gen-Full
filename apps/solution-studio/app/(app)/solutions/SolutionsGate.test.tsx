// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { I18nProvider } from '@aqar/i18n';
import type { SolutionSummary } from '../../../features/solutions/solutionService';

/**
 * The solutions route.
 *
 * The assertions are about what the route sends and reads, not about how it looks: a create goes to
 * the API and then to the new solution's own route, which is what a colleague following a link gets.
 * A screen that patched the created row into its own list would pass a render assertion and still
 * leave a list that disagrees with the database.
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
  fetchSolutions: vi.fn(),
  saveSolution: vi.fn(),
}));

const nav = vi.hoisted(() => ({
  push: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));

vi.mock('@aqar/auth', () => ({ useAuth: () => auth.value }));
vi.mock('next/navigation', () => ({ redirect: nav.redirect, useRouter: () => ({ push: nav.push }) }));
// The row's link is a real URL; in a plain jsdom test the anchor is what carries it.
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('../../../features/solutions/solutionService', () => ({
  fetchSolutions: (...args: unknown[]) => service.fetchSolutions(...args),
  saveSolution: (...args: unknown[]) => service.saveSolution(...args),
}));

const { SolutionsGate } = await import('./SolutionsGate');

const solution = (overrides: Partial<SolutionSummary> = {}): SolutionSummary => ({
  id: 'solution-1',
  title: 'Hotel onboarding',
  problem: 'Handover is manual',
  status: 'draft',
  feasibilityVerdict: 'unknown',
  createdAt: '2026-12-20T09:00:00.000Z',
  updatedAt: '2026-12-21T09:00:00.000Z',
  requirementCount: 2,
  riskCount: 1,
  ...overrides,
});

const renderRoute = () =>
  render(
    <I18nProvider initialLocale="en">
      <SolutionsGate />
    </I18nProvider>,
  );

beforeEach(() => {
  auth.value.user = { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' };
  service.fetchSolutions.mockReset();
  service.saveSolution.mockReset();
  nav.push.mockReset();
  nav.redirect.mockClear();
});

afterEach(() => cleanup());

describe('the solutions route', () => {
  it('sends a signed-out visitor to the login route and reads nothing', async () => {
    auth.value.user = null;
    service.fetchSolutions.mockResolvedValue([]);
    expect(() => renderRoute()).toThrow('redirect:/login');
    expect(service.fetchSolutions).not.toHaveBeenCalled();
  });

  it('lists the solutions the API returned, with their status and counts', async () => {
    service.fetchSolutions.mockResolvedValue([solution()]);
    renderRoute();
    expect(await screen.findByText('Hotel onboarding')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Solutions in this workspace' })).getByText('Draft')).toBeTruthy();
    expect(screen.getByText('2 requirements · 1 risk')).toBeTruthy();
    // The row is a real link, so the solution can be sent to someone and reloaded.
    expect(screen.getByRole('link', { name: 'Hotel onboarding' }).getAttribute('href')).toBe('/solutions/solution-1');
  });

  it('creates a solution with what the form sent and opens its own route', async () => {
    service.fetchSolutions.mockResolvedValue([]);
    service.saveSolution.mockResolvedValue(solution({ id: 'solution-9', title: 'Delivery handover' }));
    renderRoute();
    await screen.findByText('No solution yet.');
    fireEvent.click(screen.getAllByRole('button', { name: 'New solution' })[0]!);

    fireEvent.change(screen.getByLabelText(/^Solution title/), { target: { value: 'Delivery handover' } });
    fireEvent.change(screen.getByLabelText('The problem it answers'), { target: { value: 'Nothing is recorded' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create solution' }));
    });

    await waitFor(() =>
      expect(service.saveSolution).toHaveBeenCalledWith({ title: 'Delivery handover', problem: 'Nothing is recorded' }),
    );
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/solutions/solution-9'));
  });

  it('refuses an empty title without calling the API', async () => {
    service.fetchSolutions.mockResolvedValue([]);
    renderRoute();
    await screen.findByText('No solution yet.');
    fireEvent.click(screen.getAllByRole('button', { name: 'New solution' })[0]!);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create solution' }));
    });
    expect(await screen.findByText(/Complete the required fields|أكمل الحقول المطلوبة/)).toBeTruthy();
    expect(service.saveSolution).not.toHaveBeenCalled();
  });

  it('keeps the dialog and what was typed when the save is refused', async () => {
    service.fetchSolutions.mockResolvedValue([]);
    service.saveSolution.mockRejectedValue(new Error('refused'));
    renderRoute();
    await screen.findByText('No solution yet.');
    fireEvent.click(screen.getAllByRole('button', { name: 'New solution' })[0]!);
    fireEvent.change(screen.getByLabelText(/^Solution title/), { target: { value: 'Delivery handover' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create solution' }));
    });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect((screen.getByLabelText(/^Solution title/) as HTMLInputElement).value).toBe('Delivery handover');
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('narrows the list by search and by status', async () => {
    service.fetchSolutions.mockResolvedValue([
      solution(),
      solution({ id: 'solution-2', title: 'Payroll', problem: 'Paper sheets', status: 'approved' }),
    ]);
    renderRoute();
    await screen.findByText('Payroll');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pay' } });
    expect(screen.queryByText('Hotel onboarding')).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^Draft/ }));
    expect(screen.queryByText('Payroll')).toBeNull();
    expect(screen.getByText('Hotel onboarding')).toBeTruthy();
  });

  it('drops the previous account rows when the session changes, and ignores a late response', async () => {
    let resolveFirst: (rows: SolutionSummary[]) => void = () => {};
    service.fetchSolutions
      .mockImplementationOnce(() => new Promise<SolutionSummary[]>((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce([solution({ id: 'solution-2', title: 'Second account solution' })]);
    const view = renderRoute();

    // The first account's read is still in flight when the session changes.
    auth.value.user = { uid: 'owner-2', email: 'other@aqar.dev', displayName: 'Owner Two' };
    view.rerender(
      <I18nProvider initialLocale="en">
        <SolutionsGate />
      </I18nProvider>,
    );

    expect(await screen.findByText('Second account solution')).toBeTruthy();
    await act(async () => {
      resolveFirst([solution({ id: 'solution-1', title: 'First account solution' })]);
    });
    // The late answer belongs to the previous identity and is not rendered under the new one.
    expect(screen.queryByText('First account solution')).toBeNull();
  });
});
