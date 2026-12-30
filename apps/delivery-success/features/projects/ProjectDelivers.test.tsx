import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({ fetchChecklist: vi.fn(), saveChecklistItem: vi.fn(), linkProject: vi.fn() }));
vi.mock('./projectService', () => service);

const { ProjectDelivers } = await import('./ProjectDelivers');

const delivers = {
  proposal: { id: 'prop-1', reference: 'CP-7', status: 'accepted' },
  systems: [
    { id: 's1', nameAr: 'موقع الفندق', nameEn: 'Hotel website', category: 'direct_sales' },
    { id: 's2', nameAr: 'خرائط', nameEn: 'Maps listing', category: 'visibility' },
  ],
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('what a project delivers', () => {
  it('names the systems of the accepted proposal and links to it', () => {
    render(<ProjectDelivers projectId="p1" delivers={delivers} locale="en" onCriteriaAdded={() => {}} />);
    expect(screen.getByText('Hotel website')).toBeTruthy();
    expect(screen.getByText('Maps listing')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'CP-7' }).getAttribute('href')).toMatch(/\/proposals\?proposal=prop-1$/);
  });

  it('adds only the systems the acceptance criteria do not hold yet', async () => {
    service.fetchChecklist.mockResolvedValue([{ id: 'c1', label: 'Working and handed over: Hotel website' }]);
    service.saveChecklistItem.mockResolvedValue({});
    const onCriteriaAdded = vi.fn();
    render(<ProjectDelivers projectId="p1" delivers={delivers} locale="en" onCriteriaAdded={onCriteriaAdded} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add them to the acceptance criteria' }));
    await screen.findByText('1 criteria added.');
    expect(service.fetchChecklist).toHaveBeenCalledWith('p1', 'qualification');
    expect(service.saveChecklistItem).toHaveBeenCalledTimes(1);
    expect(service.saveChecklistItem).toHaveBeenCalledWith({
      projectId: 'p1',
      kind: 'qualification',
      label: 'Working and handed over: Maps listing',
    });
    expect(onCriteriaAdded).toHaveBeenCalled();
  });

  it('says so when a criterion could not be added', async () => {
    service.fetchChecklist.mockResolvedValue([]);
    service.saveChecklistItem.mockRejectedValue(new Error('down'));
    render(<ProjectDelivers projectId="p1" delivers={delivers} locale="en" onCriteriaAdded={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add them to the acceptance criteria' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('The criteria were not all added. Try again.'),
    );
  });

  it('says nothing is inherited without a proposal', () => {
    render(
      <ProjectDelivers
        projectId="p1"
        delivers={{ proposal: null, systems: [] }}
        locale="en"
        onCriteriaAdded={() => {}}
      />,
    );
    expect(screen.getByText(/No issued or accepted proposal is linked to this project/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('asks for a proposal choice when the preferred status is ambiguous', () => {
    render(
      <ProjectDelivers projectId="p1" delivers={{ proposal: null, systems: [], ambiguous: true }} locale="en" onCriteriaAdded={() => {}} />,
    );
    expect(screen.getByText(/Multiple proposals share the preferred status/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('saves an explicit accepted proposal choice and refreshes the project', async () => {
    service.linkProject.mockResolvedValue({});
    const refresh = vi.fn();
    render(<ProjectDelivers projectId="p1" locale="en" onCriteriaAdded={refresh} delivers={{
      proposal: null, systems: [], ambiguous: true,
      proposalOptions: [{ id: 'a', reference: 'A', status: 'accepted' }, { id: 'b', reference: 'B', status: 'accepted' }],
    }} />);
    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: 'B' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save proposal selection' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(service.linkProject).toHaveBeenCalledWith({ id: 'p1', selectedProposalId: 'b' });
  });
});
