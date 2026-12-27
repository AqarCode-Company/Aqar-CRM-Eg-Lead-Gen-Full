// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { I18nProvider } from '@aqar/i18n';
import type { SolutionDetail } from '../../../../features/solutions/solutionService';

/**
 * The one-solution route.
 *
 * The assertions are about the writes: which action each control calls, with which values, and that
 * the screen re-read the solution afterwards rather than patching its own copy. A save that only
 * redrew would pass a render assertion and leave the database without the change - which is exactly
 * the failure the journey spec exists to make impossible.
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
  fetchSolution: vi.fn(),
  saveSolution: vi.fn(),
  addRequirement: vi.fn(),
  updateRequirement: vi.fn(),
  removeRequirement: vi.fn(),
  addRisk: vi.fn(),
  updateRisk: vi.fn(),
  removeRisk: vi.fn(),
}));

const nav = vi.hoisted(() => ({
  params: { id: 'solution-1' } as { id: string },
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));

vi.mock('@aqar/auth', () => ({ useAuth: () => auth.value }));
vi.mock('next/navigation', () => ({ redirect: nav.redirect, useParams: () => nav.params }));
// The back link is a real URL; in a plain jsdom test the anchor is what carries it.
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('../../../../features/solutions/solutionService', () => ({
  fetchSolution: (...args: unknown[]) => service.fetchSolution(...args),
  saveSolution: (...args: unknown[]) => service.saveSolution(...args),
  addRequirement: (...args: unknown[]) => service.addRequirement(...args),
  updateRequirement: (...args: unknown[]) => service.updateRequirement(...args),
  removeRequirement: (...args: unknown[]) => service.removeRequirement(...args),
  addRisk: (...args: unknown[]) => service.addRisk(...args),
  updateRisk: (...args: unknown[]) => service.updateRisk(...args),
  removeRisk: (...args: unknown[]) => service.removeRisk(...args),
  fetchMarketSystems: async () => [],
}));

const { SolutionDetailGate } = await import('./SolutionDetailGate');

const STORED = '2026-12-21T09:00:00.000Z';
const RESAVED = '2026-12-24T20:00:00.000Z';

const detail = (overrides: { updatedAt?: string; status?: string; title?: string } = {}): SolutionDetail => ({
  brief: {
    id: 'solution-1',
    title: overrides.title ?? 'Hotel onboarding',
    problem: 'Handover is manual',
    proposedSolution: 'A checklist per stage',
    scopeIncluded: 'Pilot hotel',
    scopeExcluded: 'Chain rollout',
    feasibilityVerdict: 'conditional',
    feasibilityNotes: 'Needs the owner for a week',
    status: overrides.status ?? 'draft',
    system: null,
    createdAt: STORED,
    updatedAt: overrides.updatedAt ?? STORED,
  },
  requirements: [
    { id: 'req-1', kind: 'functional', statement: 'A checklist per stage.', priority: 'must', createdAt: STORED },
  ],
  risks: [
    {
      id: 'risk-1',
      description: 'Owner unavailable at launch',
      severity: 'high',
      mitigation: 'Book the week before',
      createdAt: STORED,
    },
  ],
});

const renderRoute = () =>
  render(
    <I18nProvider initialLocale="en">
      <SolutionDetailGate />
    </I18nProvider>,
  );

beforeEach(() => {
  auth.value.user = { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' };
  nav.params = { id: 'solution-1' };
  service.fetchSolution.mockReset();
  service.saveSolution.mockReset();
  service.addRequirement.mockReset();
  service.updateRequirement.mockReset();
  service.removeRequirement.mockReset();
  service.addRisk.mockReset();
  service.updateRisk.mockReset();
  service.removeRisk.mockReset();
});

afterEach(() => cleanup());

describe('the solution route', () => {
  it('shows the brief, the requirements against it and its risks', async () => {
    service.fetchSolution.mockResolvedValue(detail());
    renderRoute();

    expect(await screen.findByText('A checklist per stage.')).toBeTruthy();
    expect(screen.getByText('Owner unavailable at launch')).toBeTruthy();
    expect(screen.getByText('Severity: High')).toBeTruthy();
    expect(screen.getByText('· Mitigation: Book the week before')).toBeTruthy();
    expect(screen.getByText('Functional · Must')).toBeTruthy();
    expect(screen.getByText('This solution is draft.')).toBeTruthy();
    // The form is seeded from the stored brief, not from a blank slate.
    expect((screen.getByLabelText(/^Title/) as HTMLInputElement).value).toBe('Hotel onboarding');
    expect((screen.getByLabelText('Proposed solution') as HTMLTextAreaElement).value).toBe('A checklist per stage');
  });

  it('saves the brief with its id and the edited fields, then re-reads it', async () => {
    service.fetchSolution
      .mockResolvedValueOnce(detail())
      .mockResolvedValueOnce(detail({ title: 'Hotel handover', updatedAt: RESAVED }));
    service.saveSolution.mockResolvedValue(detail({ title: 'Hotel handover', updatedAt: RESAVED }).brief);
    renderRoute();
    await screen.findByLabelText(/^Title/);

    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Hotel handover' } });
    fireEvent.change(screen.getByLabelText('Out of scope'), { target: { value: 'Chain rollout, for now' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save the brief' }));
    });

    await waitFor(() =>
      expect(service.saveSolution).toHaveBeenCalledWith({
        id: 'solution-1',
        title: 'Hotel handover',
        problem: 'Handover is manual',
        proposedSolution: 'A checklist per stage',
        scopeIncluded: 'Pilot hotel',
        scopeExcluded: 'Chain rollout, for now',
        feasibilityVerdict: 'conditional',
        feasibilityNotes: 'Needs the owner for a week',
        // Not tied to a market system, and the form says so in the save (BR-72).
        systemId: '',
      }),
    );
    // The screen shows what the database answered, not what the form sent.
    await waitFor(() => expect(service.fetchSolution).toHaveBeenCalledTimes(2));
    await waitFor(() => expect((screen.getByLabelText(/^Title/) as HTMLInputElement).value).toBe('Hotel handover'));
  });

  it('refuses an empty title without calling the API', async () => {
    service.fetchSolution.mockResolvedValue(detail());
    renderRoute();
    await screen.findByLabelText(/^Title/);

    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: '   ' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save the brief' }));
    });
    expect(await screen.findByText('A solution title is required.')).toBeTruthy();
    expect(service.saveSolution).not.toHaveBeenCalled();
  });

  it('moves the status through a move the domain allows, and sends nothing else', async () => {
    service.fetchSolution
      .mockResolvedValueOnce(detail())
      .mockResolvedValueOnce(detail({ status: 'review', updatedAt: RESAVED }));
    service.saveSolution.mockResolvedValue(detail({ status: 'review', updatedAt: RESAVED }).brief);
    renderRoute();
    await screen.findByText('This solution is draft.');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send to review' }));
    });

    // Only the status is sent: a move cannot overwrite a paragraph another save is writing.
    await waitFor(() => expect(service.saveSolution).toHaveBeenCalledWith({ id: 'solution-1', status: 'review' }));
    await waitFor(() => expect(screen.getByText('This solution is in review.')).toBeTruthy());
    // And the moves on offer are the ones a reviewed brief allows.
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to draft' })).toBeTruthy();
  });

  it('adds a requirement against the open solution and re-reads it', async () => {
    service.fetchSolution.mockResolvedValueOnce(detail()).mockResolvedValueOnce(detail());
    service.addRequirement.mockResolvedValue({
      id: 'req-2',
      kind: 'functional',
      statement: 'One owner per stage.',
      priority: 'should',
      createdAt: STORED,
    });
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: 'Add requirement' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Requirement' }), { target: { value: 'One owner per stage.' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save requirement' }));
    });

    await waitFor(() =>
      expect(service.addRequirement).toHaveBeenCalledWith({
        briefId: 'solution-1',
        statement: 'One owner per stage.',
        kind: 'functional',
        priority: 'should',
      }),
    );
    await waitFor(() => expect(service.fetchSolution).toHaveBeenCalledTimes(2));
  });

  it('adds a risk against the open solution and re-reads it', async () => {
    service.fetchSolution.mockResolvedValueOnce(detail()).mockResolvedValueOnce(detail());
    service.addRisk.mockResolvedValue({
      id: 'risk-2',
      description: 'The pilot slips a week',
      severity: 'medium',
      mitigation: '',
      createdAt: STORED,
    });
    renderRoute();
    fireEvent.click(await screen.findByRole('button', { name: 'Add risk' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Risk' }), { target: { value: 'The pilot slips a week' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save risk' }));
    });

    await waitFor(() =>
      expect(service.addRisk).toHaveBeenCalledWith({
        briefId: 'solution-1',
        description: 'The pilot slips a week',
        severity: 'medium',
        mitigation: '',
      }),
    );
    await waitFor(() => expect(service.fetchSolution).toHaveBeenCalledTimes(2));
  });

  it('edits a requirement in place and re-reads the solution', async () => {
    service.fetchSolution.mockResolvedValueOnce(detail()).mockResolvedValueOnce(detail());
    service.updateRequirement.mockResolvedValue({
      id: 'req-1',
      kind: 'functional',
      statement: 'A checklist per stage, signed by the owner.',
      priority: 'must',
      createdAt: STORED,
    });
    renderRoute();
    await screen.findByText('A checklist per stage.');

    fireEvent.click(screen.getByRole('button', { name: 'Edit: A checklist per stage.' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Requirement' }), {
      target: { value: 'A checklist per stage, signed by the owner.' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save requirement' }));
    });

    await waitFor(() =>
      expect(service.updateRequirement).toHaveBeenCalledWith({
        id: 'req-1',
        statement: 'A checklist per stage, signed by the owner.',
        kind: 'functional',
        priority: 'must',
      }),
    );
    await waitFor(() => expect(service.fetchSolution).toHaveBeenCalledTimes(2));
  });

  it('removes a requirement only after a second click, then re-reads the solution', async () => {
    service.fetchSolution.mockResolvedValueOnce(detail()).mockResolvedValueOnce(detail());
    service.removeRequirement.mockResolvedValue('req-1');
    renderRoute();
    await screen.findByText('A checklist per stage.');

    fireEvent.click(screen.getByRole('button', { name: 'Remove: A checklist per stage.' }));
    expect(await screen.findByText('Remove this requirement?')).toBeTruthy();
    // Nothing is deleted by the first click.
    expect(service.removeRequirement).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    });
    await waitFor(() => expect(service.removeRequirement).toHaveBeenCalledWith('req-1'));
    await waitFor(() => expect(service.fetchSolution).toHaveBeenCalledTimes(2));
  });

  it('edits and removes a risk through its own actions', async () => {
    service.fetchSolution.mockResolvedValueOnce(detail()).mockResolvedValueOnce(detail()).mockResolvedValueOnce(detail());
    service.updateRisk.mockResolvedValue({
      id: 'risk-1',
      description: 'Owner unavailable for launch week',
      severity: 'high',
      mitigation: 'Book the week before',
      createdAt: STORED,
    });
    service.removeRisk.mockResolvedValue('risk-1');
    renderRoute();
    await screen.findByText('Owner unavailable at launch');

    fireEvent.click(screen.getByRole('button', { name: 'Edit: Owner unavailable at launch' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Risk' }), { target: { value: 'Owner unavailable for launch week' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save risk' }));
    });
    await waitFor(() =>
      expect(service.updateRisk).toHaveBeenCalledWith({
        id: 'risk-1',
        description: 'Owner unavailable for launch week',
        severity: 'high',
        mitigation: 'Book the week before',
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: /^Remove: Owner unavailable/ }));
    expect(await screen.findByText('Remove this risk?')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    });
    await waitFor(() => expect(service.removeRisk).toHaveBeenCalledWith('risk-1'));
  });

  it('says a solution is not in this workspace instead of offering a retry that cannot work', async () => {
    service.fetchSolution.mockRejectedValue(Object.assign(new Error('No such brief.'), { status: 404, code: 'not_found' }));
    renderRoute();

    expect(await screen.findByText('This solution is not in your workspace.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All solutions' }).getAttribute('href')).toBe('/solutions');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('drops the previous account solution when the session changes, and ignores a late response', async () => {
    let resolveFirst: (value: SolutionDetail) => void = () => {};
    service.fetchSolution
      .mockImplementationOnce(() => new Promise<SolutionDetail>((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce(detail({ title: 'Second account solution' }));
    const view = renderRoute();

    auth.value.user = { uid: 'owner-2', email: 'other@aqar.dev', displayName: 'Owner Two' };
    view.rerender(
      <I18nProvider initialLocale="en">
        <SolutionDetailGate />
      </I18nProvider>,
    );

    expect(await screen.findByText('Second account solution')).toBeTruthy();
    await act(async () => {
      resolveFirst(detail({ title: 'First account solution' }));
    });
    expect(screen.queryByText('First account solution')).toBeNull();
  });
});
