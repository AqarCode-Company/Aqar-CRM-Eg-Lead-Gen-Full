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

it('does not let an older initial read replace links refreshed after a mutation', async () => {
  const finding = { id: 'f1', body: 'Customers need booking', questionId: null, certainty: 'verified' as const, createdAt: '', sources: [] };
  let resolveInitial!: (value: unknown) => void;
  let reads = 0;
  callApi.mockImplementation((_action: string, input: { operation?: string }) => {
    if (input.operation === 'brief-options') return Promise.resolve({ briefs: [{ id: 'b1', title: 'Booking' }] });
    if (input.operation === 'link') return Promise.resolve({ changed: true });
    reads += 1;
    if (reads === 1) return new Promise((resolve) => { resolveInitial = resolve; });
    return Promise.resolve({ links: [{ findingId: 'f1', briefId: 'b1', briefTitle: 'New solution' }] });
  });
  render(<ResearchBriefLinksPanel projectId="p1" findings={[finding]} locale="en" />);
  fireEvent.click(screen.getByRole('combobox', { name: 'Finding' }));
  fireEvent.click(await screen.findByRole('option', { name: finding.body }));
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  fireEvent.click(await screen.findByRole('combobox', { name: 'Solution' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Booking' }));
  fireEvent.click(screen.getByRole('button', { name: 'Link' }));
  await waitFor(() => expect(reads).toBe(2));
  resolveInitial({ links: [{ findingId: 'f0', briefId: 'b0', briefTitle: 'Stale solution' }] });
  await waitFor(() => expect(screen.queryByText('Stale solution')).toBeNull());
  expect(screen.getByText('New solution')).toBeTruthy();
});

it('retries the link that failed instead of only reloading the list', async () => {
  const finding = { id: 'f1', body: 'Customers need booking', questionId: null, certainty: 'verified' as const, createdAt: '', sources: [] };
  let linkCalls = 0;
  callApi.mockImplementation(async (_action: string, input: { operation?: string }) => {
    if (input.operation === 'brief-options') return { briefs: [{ id: 'b1', title: 'Booking' }] };
    if (input.operation === 'link') {
      linkCalls += 1;
      if (linkCalls === 1) throw new Error('offline');
      return { changed: true };
    }
    return { links: [] };
  });
  render(<ResearchBriefLinksPanel projectId="p1" findings={[finding]} locale="en" />);
  fireEvent.click(screen.getByRole('combobox', { name: 'Finding' }));
  fireEvent.click(await screen.findByRole('option', { name: finding.body }));
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  fireEvent.click(await screen.findByRole('combobox', { name: 'Solution' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Booking' }));
  fireEvent.click(screen.getByRole('button', { name: 'Link' }));
  await screen.findByText('Could not link the finding to the solution.');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(callApi.mock.calls.filter(([action, input]) => action === 'research-brief-links'
    && (input as { operation?: string }).operation === 'link')).toHaveLength(2));
  expect(linkCalls).toBe(2);
});

it('refreshes after an uncertain create instead of submitting it twice', async () => {
  const finding = { id: 'f1', body: 'Customers need booking', questionId: null, certainty: 'verified' as const, createdAt: '', sources: [] };
  let createCalls = 0;
  let reads = 0;
  callApi.mockImplementation(async (_action: string, input: { operation?: string }) => {
    if (input.operation === 'create') {
      createCalls += 1;
      throw new Error('connection closed after commit');
    }
    reads += 1;
    if (reads === 1) return { links: [] };
    return { links: [{ findingId: 'f1', briefId: 'b2', briefTitle: 'Created solution' }] };
  });
  render(<ResearchBriefLinksPanel projectId="p1" findings={[finding]} locale="en" />);
  await screen.findByText('No findings linked to solutions yet.');
  fireEvent.click(screen.getByRole('combobox', { name: 'Finding' }));
  fireEvent.click(await screen.findByRole('option', { name: finding.body }));
  fireEvent.click(screen.getByRole('button', { name: 'Create linked solution' }));
  await screen.findByText('Could not confirm solution creation. Refresh linked solutions before trying again.');
  expect((screen.getByRole('button', { name: 'Create linked solution' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Refresh links' }));
  expect(await screen.findByText('Created solution')).toBeTruthy();
  expect(createCalls).toBe(1);
});

it('does not repeat a successful link when the following refresh fails', async () => {
  const finding = { id: 'f1', body: 'Customers need booking', questionId: null, certainty: 'verified' as const, createdAt: '', sources: [] };
  let linkCalls = 0;
  let reads = 0;
  callApi.mockImplementation(async (_action: string, input: { operation?: string }) => {
    if (input.operation === 'brief-options') return { briefs: [{ id: 'b1', title: 'Booking' }] };
    if (input.operation === 'link') {
      linkCalls += 1;
      return { changed: true };
    }
    reads += 1;
    if (reads === 1) return { links: [] };
    if (reads === 2) throw new Error('refresh unavailable');
    return { links: [{ findingId: 'f1', briefId: 'b1', briefTitle: 'Booking' }] };
  });
  render(<ResearchBriefLinksPanel projectId="p1" findings={[finding]} locale="en" />);
  await screen.findByText('No findings linked to solutions yet.');
  fireEvent.click(screen.getByRole('combobox', { name: 'Finding' }));
  fireEvent.click(await screen.findByRole('option', { name: finding.body }));
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  fireEvent.click(await screen.findByRole('combobox', { name: 'Solution' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Booking' }));
  fireEvent.click(screen.getByRole('button', { name: 'Link' }));
  await screen.findByText('Could not load links.');
  expect(linkCalls).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByRole('link', { name: 'Booking' });
  expect(linkCalls).toBe(1);
});

it('does not repeat a successful unlink when refreshing links fails', async () => {
  let unlinkCalls = 0;
  let reads = 0;
  callApi.mockImplementation(async (_action: string, input: { operation?: string }) => {
    if (input.operation === 'unlink') {
      unlinkCalls += 1;
      return { changed: true };
    }
    reads += 1;
    if (reads === 2) throw new Error('refresh failed');
    return { links: reads === 1 ? [{ findingId: 'f1', briefId: 'b1', briefTitle: 'Booking' }] : [] };
  });
  render(<ResearchBriefLinksPanel projectId="p1" findings={[]} locale="en" />);
  await screen.findByRole('link', { name: 'Booking' });
  fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));
  await screen.findByText('Could not load links.');
  expect(unlinkCalls).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByText('No findings linked to solutions yet.');
  expect(unlinkCalls).toBe(1);
});

it('does not repeat a successful create when refreshing links fails', async () => {
  const finding = { id: 'f1', body: 'Customers need booking', questionId: null, certainty: 'verified' as const, createdAt: '', sources: [] };
  let createCalls = 0;
  let reads = 0;
  callApi.mockImplementation(async (_action: string, input: { operation?: string }) => {
    if (input.operation === 'create') {
      createCalls += 1;
      return { briefId: 'b2', changed: true };
    }
    reads += 1;
    if (reads === 2) throw new Error('refresh failed');
    return { links: reads === 1 ? [] : [{ findingId: 'f1', briefId: 'b2', briefTitle: 'Created solution' }] };
  });
  render(<ResearchBriefLinksPanel projectId="p1" findings={[finding]} locale="en" />);
  await screen.findByText('No findings linked to solutions yet.');
  fireEvent.click(screen.getByRole('combobox', { name: 'Finding' }));
  fireEvent.click(await screen.findByRole('option', { name: finding.body }));
  fireEvent.click(screen.getByRole('button', { name: 'Create linked solution' }));
  await screen.findByText('Could not load links.');
  expect(createCalls).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByRole('link', { name: 'Created solution' });
  expect(createCalls).toBe(1);
});
