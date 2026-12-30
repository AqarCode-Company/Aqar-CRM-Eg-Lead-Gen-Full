import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({ recordProjectCost: vi.fn(), fetchProject: vi.fn() }));
vi.mock('./projectService', () => service);
import { ProjectCosts } from './ProjectCosts';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('records a cost and refreshes the shared contribution', async () => {
  const profitability = { projectId: 'p1', proposalId: 'q1', costPiasters: 0,
    netCollectedPiasters: 50000, recurringCollectedPiasters: 0, commissionPiasters: null, contributionPiasters: 50000 };
  const initial = { entries: [], profitability, categories: [] };
  service.recordProjectCost.mockResolvedValue(undefined);
  service.fetchProject.mockResolvedValue({ costLedger: { entries: [{ id: 'c1', kind: 'cost', amountPiasters: 12550,
    reference: 'cost-1', description: 'Hosting', reversesId: null, recordedAt: '2026-01-01', category: 'infrastructure' }], categories: [],
    profitability: { ...profitability, costPiasters: 12550, contributionPiasters: 37450 } } });
  render(<ProjectCosts projectId="p1" initial={initial} locale="en" />);
  fireEvent.change(screen.getByLabelText('Amount in EGP'), { target: { value: '125.50' } });
  fireEvent.change(screen.getByLabelText('Reference'), { target: { value: 'cost-1' } });
  fireEvent.change(screen.getByLabelText('Description or reversal reason'), { target: { value: 'Hosting' } });
  fireEvent.click(screen.getByRole('button', { name: 'Record entry' }));
  expect(await screen.findByText('cost-1')).toBeTruthy();
  expect(service.recordProjectCost).toHaveBeenCalledWith({ projectId: 'p1', amount: '125.50', reference: 'cost-1', description: 'Hosting', category: 'uncategorized' });
  expect(screen.getByText(/374.50/)).toBeTruthy();
});
