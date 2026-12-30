// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

import { SolutionDetailView } from './SolutionDetailView';
import type { SolutionDetail } from './solutionService';

const booking = { id: 'sys-booking', nameAr: 'محرك حجز', nameEn: 'Booking engine' };
const detail = (system: SolutionDetail['brief']['system']): SolutionDetail => ({
  brief: {
    id: 'b1',
    title: 'Direct bookings',
    problem: '',
    proposedSolution: '',
    scopeIncluded: '',
    scopeExcluded: '',
    feasibilityVerdict: 'unknown',
    feasibilityNotes: '',
    status: 'draft',
    system,
    createdAt: '2027-01-01T10:00:00Z',
    updatedAt: '2027-01-01T10:00:00Z',
  },
  requirements: [],
  risks: [],
});

let systems: () => Promise<unknown>;
beforeEach(() => {
  systems = async () => ({ systems: [booking, { id: 'sys-maps', nameAr: 'خرائط', nameEn: 'Maps listing', code: 'geo' }] });
  callApi.mockReset();
  callApi.mockImplementation(async (action: string) => {
    if (action === 'market-systems-map') return systems();
    if (action === 'research-brief-links') return { links: [] };
    if (action === 'solution-brief-provenance') return { provenance: { producedProposalId: null, proposal: null } };
    if (action === 'solution-blueprint-get') return { blueprint: null, steps: [] };
    return {};
  });
});
afterEach(cleanup);

function renderView(value: SolutionDetail, onSaveBrief = vi.fn()) {
  render(
    <SolutionDetailView
      detail={value}
      locale="en"
      busy={false}
      savedAt={null}
      writeError={null}
      onSaveBrief={onSaveBrief}
      onMoveStatus={() => {}}
      onAddRequirement={async () => {}}
      onUpdateRequirement={async () => {}}
      onDeleteRequirement={() => {}}
      onAddRisk={async () => {}}
      onUpdateRisk={async () => {}}
      onDeleteRisk={() => {}}
    />,
  );
  return onSaveBrief;
}

describe('the market system a solution builds (BR-72)', () => {
  it('ties the brief to a system from the market map and saves it with the brief', async () => {
    const onSaveBrief = renderView(detail(null));
    expect(screen.getAllByText('Not tied to a system').length).toBeGreaterThan(0);
    await waitFor(() => expect(callApi).toHaveBeenCalledWith('market-systems-map', {}));
    fireEvent.click(screen.getByRole('combobox', { name: /The system it builds/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'Booking engine' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save the brief' }));
    expect(onSaveBrief).toHaveBeenCalledWith(expect.objectContaining({ systemId: 'sys-booking' }));
  });

  it('shows the linked system by name with a way to the market map', async () => {
    renderView(detail(booking));
    const status = screen.getByRole('heading', { name: 'Status' }).closest('section') ?? document.body;
    const link = within(status as HTMLElement).getByRole('link', { name: 'Booking engine' });
    expect(link.getAttribute('href')).toMatch(/\/systems$/);
  });

  it('keeps the stored link when the map cannot be read, so a save does not drop it', async () => {
    systems = async () => {
      throw new Error('offline');
    };
    const onSaveBrief = renderView(detail(booking));
    await waitFor(() => expect(callApi).toHaveBeenCalledWith('market-systems-map', {}));
    fireEvent.click(screen.getByRole('button', { name: 'Save the brief' }));
    expect(onSaveBrief).toHaveBeenCalledWith(expect.objectContaining({ systemId: 'sys-booking' }));
  });
});
