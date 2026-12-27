// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import type { DeliveryProject, ProjectDetail } from '../../../features/projects/projectService';

/**
 * The delivery chain route.
 *
 * Three writes, in the order a delivery happens: a project, a milestone under it, a deliverable
 * against that milestone. Each assertion is about what the screen sent and that it re-read
 * afterwards, because a create that only redrew would pass a render test and leave the database
 * without the row.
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
  fetchProjects: vi.fn(),
  fetchProject: vi.fn(),
  saveProject: vi.fn(),
  addMilestone: vi.fn(),
  addDeliverable: vi.fn(),
  updateMilestone: vi.fn(),
  updateDeliverable: vi.fn(),
  fetchWonOpportunities: vi.fn(),
  linkProject: vi.fn(),
  fetchChecklist: vi.fn(),
  saveChecklistItem: vi.fn(),
  startOnboarding: vi.fn(),
}));

vi.mock('@aqar/auth', () => ({ useAuth: () => auth.value }));
const nav = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));
vi.mock('next/navigation', () => ({ redirect: nav.redirect }));
vi.mock('../../../features/projects/projectService', () => service);
// The open project lists its documents too. Left real, that read failed against no server at all, and
// its alert landed in whichever assertion was running when the connection was refused.
const documents = vi.hoisted(() => ({ listProjectDocuments: vi.fn(), uploadProjectDocument: vi.fn() }));
vi.mock('../../../features/projects/projectDocumentService', () => documents);

const { ProjectsGate } = await import('./ProjectsGate');

const project: DeliveryProject = {
  id: 'project-1',
  name: 'Dahab onboarding',
  clientName: 'Dahab Hostel',
  handoverNotes: '',
  status: 'planned',
  health: 'unknown',
  slaTargetDays: null,
  startedAt: null,
  dueAt: null,
  createdAt: '2026-12-24T00:00:00.000Z',
  updatedAt: '2026-12-24T00:00:00.000Z',
};

const detail: ProjectDetail = {
  project,
  milestones: [{ id: 'ms-1', name: 'Kickoff', position: 0, status: 'pending', dueAt: null, reachedAt: null }],
  deliverables: [
    { id: 'dl-1', name: 'Access pack', kind: 'document', status: 'pending', milestoneId: 'ms-1', createdAt: '2026-12-24T00:00:00.000Z' },
  ],
};

function renderGate() {
  return render(
    <I18nProvider initialLocale="en">
      <ProjectsGate />
    </I18nProvider>,
  );
}

beforeEach(() => {
  auth.value = {
    authReady: true,
    authConfigured: true,
    user: { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' },
  };
  service.fetchProjects.mockReset().mockResolvedValue([project]);
  service.fetchProject.mockReset().mockResolvedValue(detail);
  service.saveProject.mockReset();
  service.addMilestone.mockReset();
  service.addDeliverable.mockReset();
  service.updateMilestone.mockReset().mockResolvedValue(undefined);
  service.updateDeliverable.mockReset().mockResolvedValue(undefined);
  service.fetchWonOpportunities.mockReset().mockResolvedValue([]);
  service.fetchChecklist.mockReset().mockResolvedValue([]);
  documents.listProjectDocuments.mockReset().mockResolvedValue({ documents: [], maxBytes: 5 * 1024 * 1024 });
  documents.uploadProjectDocument.mockReset();
  service.startOnboarding.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('the delivery projects route', () => {
  it('sends a signed-out visitor to the login route and reads nothing', () => {
    auth.value = { ...auth.value, user: null };

    expect(() => renderGate()).toThrow('redirect:/login');
    expect(nav.redirect).toHaveBeenCalledWith('/login');
    expect(service.fetchProjects).not.toHaveBeenCalled();
  });

  it('creates a project with what the form sent, then opens it from the database', async () => {
    service.saveProject.mockResolvedValue(project);

    renderGate();
    fireEvent.click((await screen.findAllByRole('button', { name: 'New project' }))[0]!);

    fireEvent.change(await screen.findByLabelText(/Project name/), { target: { value: 'Dahab onboarding' } });
    fireEvent.change(screen.getByLabelText(/^Client/), { target: { value: 'Dahab Hostel' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));

    await waitFor(() =>
      expect(service.saveProject).toHaveBeenCalledWith({ name: 'Dahab onboarding', clientName: 'Dahab Hostel' }),
    );
    await waitFor(() => expect(service.fetchProject).toHaveBeenCalledWith('project-1'));
    expect(await screen.findByText('1. Kickoff')).toBeTruthy();
  });

  it('refuses an empty project name where the reader is, instead of doing nothing', async () => {
    renderGate();
    fireEvent.click((await screen.findAllByRole('button', { name: 'New project' }))[0]!);

    const create = await screen.findByRole('button', { name: 'Create project' });
    fireEvent.click(create);

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/required fields: Project name|الحقول المطلوبة: Project name/);
    expect(screen.getByLabelText(/Project name/).getAttribute('aria-invalid')).toBe('true');
    // Nothing was sent.
    expect(service.saveProject).not.toHaveBeenCalled();
  });

  it('does not carry a milestone from the previous project into the next one', async () => {
    const other: ProjectDetail = {
      project: { ...project, id: 'project-2', name: 'Second project' },
      milestones: [{ id: 'ms-2', name: 'Other kickoff', position: 0, status: 'pending', dueAt: null, reachedAt: null }],
      deliverables: [],
    };
    service.fetchProjects.mockResolvedValue([project, other.project]);
    service.fetchProject.mockResolvedValueOnce(detail).mockResolvedValueOnce(other);
    service.addDeliverable.mockResolvedValue(detail.deliverables[0]);

    renderGate();

    // Open the first project and choose its milestone for a deliverable.
    const [firstOpen] = await screen.findAllByRole('button', { name: 'Open' });
    if (!firstOpen) throw new Error('the project list rendered no Open button');
    fireEvent.click(firstOpen);
    await screen.findByText('1. Kickoff');
    fireEvent.change(screen.getByLabelText('Milestone this belongs to'), { target: { value: 'ms-1' } });

    // Back to the list and into the second project: the picker must not still be pointing at the first one's milestone.
    fireEvent.click(screen.getByRole('button', { name: 'All projects' }));
    const secondOpen = screen.getAllByRole('button', { name: 'Open' })[1];
    if (!secondOpen) throw new Error('the second project rendered no Open button');
    fireEvent.click(secondOpen);
    await screen.findByText('1. Other kickoff');

    fireEvent.change(screen.getByLabelText('Deliverable'), { target: { value: 'Second pack' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add deliverable' }));

    await waitFor(() =>
      expect(service.addDeliverable).toHaveBeenCalledWith({
        projectId: 'project-2',
        name: 'Second pack',
        kind: 'document',
        milestoneId: null,
      }),
    );
  });

  it('adds a milestone and then a deliverable against that milestone', async () => {
    service.addMilestone.mockResolvedValue(detail.milestones[0]);
    service.addDeliverable.mockResolvedValue(detail.deliverables[0]);

    renderGate();

    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    await screen.findByText('1. Kickoff');

    fireEvent.change(screen.getByLabelText('Milestone'), { target: { value: 'Kickoff' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add milestone' }));
    await waitFor(() =>
      expect(service.addMilestone).toHaveBeenCalledWith({ projectId: 'project-1', name: 'Kickoff' }),
    );

    // The milestone picker is the shared Select, a button-based combobox: a synthetic `change`
    // event does not drive it, so the unit test leaves it unset and the journey spec proves the
    // link by clicking the real control.
    fireEvent.change(screen.getByLabelText('Deliverable'), { target: { value: 'Access pack' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add deliverable' }));
    await waitFor(() =>
      expect(service.addDeliverable).toHaveBeenCalledWith({
        projectId: 'project-1',
        name: 'Access pack',
        kind: 'document',
        milestoneId: null,
      }),
    );
  });

  it('drops the previous account rows when the session changes, and ignores a late response', async () => {
    const view = renderGate();
    await screen.findByText(/Dahab onboarding/);

    // Open A's project with the response held back, so it lands after the switch.
    let resolveLate: ((value: ProjectDetail) => void) | undefined;
    service.fetchProject.mockReturnValueOnce(
      new Promise<ProjectDetail>((resolve) => {
        resolveLate = resolve;
      }),
    );
    const [openButton] = screen.getAllByRole('button', { name: 'Open' });
    if (!openButton) throw new Error('the project list rendered no Open button');
    fireEvent.click(openButton);

    // Switch the session to another account. Its list is a different read, and empty.
    auth.value = {
      authReady: true,
      authConfigured: true,
      user: { uid: 'owner-2', email: 'second@aqar.dev', displayName: 'Second' },
    };
    service.fetchProjects.mockResolvedValue([]);
    view.rerender(
      <I18nProvider initialLocale="en">
        <ProjectsGate />
      </I18nProvider>,
    );

    // A's project is gone rather than left on screen while B's read is in flight.
    await waitFor(() => expect(screen.queryByText(/Dahab onboarding/)).toBeNull());
    expect(await screen.findByText(/No delivery project yet/)).toBeTruthy();

    // The late response for A lands now, and it must not render into B's session.
    await act(async () => {
      resolveLate?.(detail);
    });
    expect(screen.queryByText('1. Kickoff')).toBeNull();
    expect(service.fetchProjects).toHaveBeenCalledTimes(2);
  });

  /** The shared Select is a button-based combobox, so it is driven the way a reader drives it. */
  async function choose(label: string | RegExp, option: string) {
    fireEvent.click(await screen.findByRole('combobox', { name: label }));
    fireEvent.click(await screen.findByRole('option', { name: option }));
  }

  it('starts a project from a won deal, and says so when the deal already has one', async () => {
    service.fetchWonOpportunities.mockResolvedValue([{ id: 'opp-1', title: 'Hotel site', companyName: 'Dahab' }]);
    service.saveProject.mockRejectedValueOnce(Object.assign(new Error('exists'), { code: 'project_exists' })).mockResolvedValue(project);
    renderGate();
    fireEvent.click((await screen.findAllByRole('button', { name: 'New project' }))[0]!);

    await choose('Won opportunity', 'Hotel site · Dahab');
    fireEvent.click(screen.getByRole('button', { name: 'Start delivery' }));
    expect((await screen.findByRole('alert')).textContent).toContain('already has a delivery project');

    // The choice survives the refusal, so trying again does not start from an empty form.
    fireEvent.click(screen.getByRole('button', { name: 'Start delivery' }));
    await screen.findByText('1. Kickoff');
    expect(service.saveProject).toHaveBeenLastCalledWith({ opportunityId: 'opp-1' });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says the documents could not be loaded, not that an upload failed', async () => {
    documents.listProjectDocuments.mockRejectedValue(new Error('unreachable'));
    renderGate();
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));

    expect((await screen.findByRole('alert')).textContent).toBe('The documents could not be loaded.');
  });

  it('starts onboarding from the usual steps and counts what is settled, apart from the other checklist', async () => {
    const step = (id: string, state: string) => ({ id, label: `Step ${id}`, state, note: '', position: 0 });
    let steps: ReturnType<typeof step>[] = [];
    service.fetchChecklist.mockImplementation(async (_id: string, kind: string) => (kind === 'onboarding' ? steps : []));
    service.startOnboarding.mockImplementation(async () => {
      steps = [step('a', 'met'), step('b', 'waived'), step('c', 'pending')];
    });
    renderGate();
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Start with the usual steps' }));

    expect(await screen.findByText('2 of 3 settled')).toBeTruthy();
    expect(service.startOnboarding).toHaveBeenCalledWith(project.id, expect.arrayContaining(['Hold the kickoff meeting']));
    expect(screen.queryByRole('button', { name: 'Start with the usual steps' })).toBeNull();
    expect(screen.getByText('No criterion recorded yet.')).toBeTruthy();
  });

  it('sends only the project fields the reader changed', async () => {
    service.saveProject.mockResolvedValue(project);
    renderGate();
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    const save = await screen.findByRole('button', { name: 'Save project' });
    expect(save).toHaveProperty('disabled', true);

    await choose('Status', 'In progress');
    // The field is found by its label, which is also what a screen reader announces for it.
    fireEvent.click(screen.getByRole('button', { name: /^Due date/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Today' }));
    const now = new Date();
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
    fireEvent.click(save);
    await waitFor(() =>
      expect(service.saveProject).toHaveBeenCalledWith({ id: 'project-1', status: 'in_progress', dueAt: today }),
    );
  });

  it('moves a milestone and a deliverable, then reads the project again', async () => {
    renderGate();
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    await choose(/Milestone status: Kickoff/, 'Reached');
    await waitFor(() =>
      expect(service.updateMilestone).toHaveBeenCalledWith({ projectId: 'project-1', id: 'ms-1', status: 'reached' }),
    );
    await waitFor(() => expect(service.fetchProject).toHaveBeenCalledTimes(2));
    await choose(/Deliverable status: Access pack/, 'Accepted');
    await waitFor(() =>
      expect(service.updateDeliverable).toHaveBeenCalledWith({ projectId: 'project-1', id: 'dl-1', status: 'accepted' }),
    );
  });

  it('keeps the screen and the typed name when a create is refused', async () => {
    service.saveProject.mockRejectedValue(new Error('The database is unreachable.'));
    renderGate();
    fireEvent.click((await screen.findAllByRole('button', { name: 'New project' }))[0]!);
    fireEvent.change(await screen.findByLabelText(/Project name/), { target: { value: 'Second project' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
    expect((await screen.findByRole('alert')).textContent).toContain('unreachable');
    expect(screen.getByLabelText(/Project name/)).toHaveProperty('value', 'Second project');
    expect(screen.getByText(/Dahab onboarding/)).toBeTruthy();
  });
});
