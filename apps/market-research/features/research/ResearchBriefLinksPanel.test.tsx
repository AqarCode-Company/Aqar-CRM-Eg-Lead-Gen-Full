// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));
import { ResearchBriefLinksPanel } from './ResearchBriefLinksPanel';

beforeEach(() => {
  callApi.mockReset().mockImplementation(async (_action: string, input: { operation?: string }) => {
    if (input.operation === 'brief-options') return { briefs: [{ id: 'b1', title: 'Booking' }] };
    if (input.operation === 'create') return { briefId: 'b2', changed: true };
    if (input.operation === 'link') return { changed: true };
    return { links: [] };
  });
});
afterEach(cleanup);

it('links an existing solution or creates one from the selected finding', async () => {
  const finding = { id: 'f1', body: 'Customers need booking', questionId: null, certainty: 'verified' as const, createdAt: '', sources: [] };
  render(<ResearchBriefLinksPanel projectId="p1" findings={[finding]} locale="en" />);
  fireEvent.click(screen.getByRole('combobox', { name: 'Finding' }));
  fireEvent.click(await screen.findByRole('option', { name: finding.body }));
  expect(screen.getByRole('textbox', { name: 'New solution title' })).toHaveProperty('value', finding.body);
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  fireEvent.click(await screen.findByRole('combobox', { name: 'Solution' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Booking' }));
  fireEvent.click(screen.getByRole('button', { name: 'Link' }));
  await waitFor(() => expect(callApi).toHaveBeenCalledWith('research-brief-links', { operation: 'link', findingId: 'f1', briefId: 'b1' }));
  await waitFor(() => expect((screen.getByRole('button', { name: 'Create linked solution' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: 'Create linked solution' }));
  await waitFor(() => expect(callApi).toHaveBeenCalledWith('research-brief-links', {
    operation: 'create', findingId: 'f1', title: finding.body,
  }));
});

it('retries a failed link read without losing the project', async () => {
  callApi.mockRejectedValueOnce(new Error('offline'));
  render(<ResearchBriefLinksPanel projectId="p1" findings={[]} locale="en" />);
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByText('No findings linked to solutions yet.');
  expect(callApi).toHaveBeenLastCalledWith('research-brief-links', { projectId: 'p1' });
});

it('does not display a previous project response after switching projects', async () => {
  let resolveOld!: (value: unknown) => void;
  callApi.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
  const view = render(<ResearchBriefLinksPanel projectId="old" findings={[]} locale="en" />);
  view.rerender(<ResearchBriefLinksPanel projectId="new" findings={[]} locale="en" />);
  await screen.findByText('No findings linked to solutions yet.');
  resolveOld({ links: [{ findingId: 'f', briefId: 'b', briefTitle: 'Old solution' }] });
  await waitFor(() => expect(screen.queryByText('Old solution')).toBeNull());
});
