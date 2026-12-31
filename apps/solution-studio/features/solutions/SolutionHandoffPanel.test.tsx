// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));
import { SolutionHandoffPanel } from './SolutionHandoffPanel';

beforeEach(() => {
  callApi.mockReset();
  callApi.mockImplementation(async (action: string) => {
    if (action === 'solution-brief-provenance') return { provenance: { producedProposalId: null, proposal: null } };
    if (action === 'commercial-proposals') return { proposals: [{ id: 'p1', reference: 'CP-1', clientName: 'Client', status: 'draft' }] };
    if (action === 'solution-blueprint-get') return { blueprint: { id: 'b1', handoffProjectId: null } };
    if (action === 'delivery-projects-page') return { projects: [{ id: 'd1', name: 'Project' }] };
    return {};
  });
});
afterEach(cleanup);

describe('solution handoffs', () => {
  it('links the selected proposal to the brief', async () => {
    render(<SolutionHandoffPanel briefId="s1" locale="en" />);
    const picker = await screen.findByRole('combobox', { name: 'Commercial proposal' });
    fireEvent.click(picker);
    fireEvent.click(await screen.findByRole('option', { name: /CP-1/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Link proposal' }));
    await waitFor(() => expect(callApi).toHaveBeenCalledWith('solution-brief-link-proposal', { briefId: 's1', proposalId: 'p1' }));
  });

  it('hands the blueprint to the selected project', async () => {
    render(<SolutionHandoffPanel briefId="s1" locale="en" />);
    const picker = await screen.findByRole('combobox', { name: 'Delivery project' });
    fireEvent.click(picker);
    fireEvent.click(await screen.findByRole('option', { name: 'Project' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hand off to project' }));
    await waitFor(() => expect(callApi).toHaveBeenCalledWith('solution-blueprint-save', {
      id: 'b1', handoffProjectId: 'd1', status: 'handed_off',
    }));
  });

  it('keeps the selection and displays a failed write', async () => {
    render(<SolutionHandoffPanel briefId="s1" locale="en" />);
    const picker = await screen.findByRole('combobox', { name: 'Commercial proposal' });
    fireEvent.click(picker);
    fireEvent.click(await screen.findByRole('option', { name: /CP-1/ }));
    callApi.mockRejectedValueOnce(new Error('write failed'));
    fireEvent.click(screen.getByRole('button', { name: 'Link proposal' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(picker.textContent).toContain('CP-1');
  });
});

it('shows the linked project name even when it is outside the first page', async () => {
  callApi.mockImplementation(async (action: string) => {
    if (action === 'solution-brief-provenance') return { provenance: { producedProposalId: null, proposal: null } };
    if (action === 'commercial-proposals') return { proposals: [] };
    if (action === 'solution-blueprint-get') return { blueprint: { id: 'b1', handoffProjectId: 'old' } };
    if (action === 'delivery-projects-page') return { projects: [] };
    if (action === 'delivery-project-get') return { project: { id: 'old', name: 'Older delivery' } };
    return {};
  });
  render(<SolutionHandoffPanel briefId="s1" locale="en" />);
  const picker = await screen.findByRole('combobox', { name: 'Delivery project' });
  fireEvent.click(picker);
  expect(await screen.findByRole('option', { name: 'Older delivery' })).toBeTruthy();
  expect(screen.getByRole('option', { name: 'Older delivery' }).getAttribute('aria-selected')).toBe('true');
  expect(screen.queryByRole('option', { name: 'old' })).toBeNull();
  expect(picker.textContent).toContain('Older delivery');
});

it('labels a linked project it cannot resolve instead of showing its id', async () => {
  callApi.mockImplementation(async (action: string) => {
    if (action === 'solution-brief-provenance') return { provenance: { producedProposalId: null, proposal: null } };
    if (action === 'commercial-proposals') return { proposals: [] };
    if (action === 'solution-blueprint-get') return { blueprint: { id: 'b1', handoffProjectId: 'old' } };
    if (action === 'delivery-projects-page') return { projects: [] };
    if (action === 'delivery-project-get') throw new Error('offline');
    return {};
  });
  render(<SolutionHandoffPanel briefId="s1" locale="en" />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(callApi.mock.calls.filter(([action]) => action === 'delivery-project-get')).toHaveLength(2));
  const picker = await screen.findByRole('combobox', { name: 'Delivery project' });
  fireEvent.click(picker);
  expect(await screen.findByRole('option', { name: 'Project unavailable' })).toBeTruthy();
  expect(screen.queryByRole('option', { name: 'old' })).toBeNull();
});
