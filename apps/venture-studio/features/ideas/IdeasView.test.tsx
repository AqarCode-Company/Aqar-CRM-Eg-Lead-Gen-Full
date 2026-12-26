import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';
import type { Idea } from './ideaService';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: 'owner-1' } }) }));

const { IdeasView } = await import('./IdeasView');

const idea: Idea = {
  id: 'idea-1',
  title: 'Idea from the parity fixture',
  summary: 'A summary worth rendering.',
  problemStatement: null,
  hypothesis: null,
  targetAudience: null,
  expectedValue: null,
  origin: 'user',
  originDetail: null,
  sectorId: null,
  companyId: null,
  priority: 40,
  status: 'draft',
  decisionReason: null,
  validationNotes: null,
  convertedType: null,
  convertedId: null,
  convertedTitle: null,
  convertedAt: null,
  sector: null,
  evaluation: null,
  evaluationSector: null,
  createdAt: '2026-12-21T00:00:00.000Z',
  updatedAt: '2026-12-21T00:00:00.000Z',
};

function renderView() {
  return render(
    <I18nProvider>
      <ToastProvider>
        <IdeasView />
      </ToastProvider>
    </I18nProvider>,
  );
}

describe('migrated IdeasView', () => {
  beforeEach(() => {
    callApi.mockReset();
  });

  afterEach(cleanup);

  it('loads the first page through the ideas-page action and renders the record', async () => {
    callApi.mockResolvedValue({ ideas: [idea], hasMore: false, nextCursor: null });
    renderView();
    expect(await screen.findByText('Idea from the parity fixture')).toBeTruthy();
    expect(screen.getByText('مسودة')).toBeTruthy();
    expect(callApi).toHaveBeenCalledWith('ideas-page', expect.objectContaining({ limit: 50 }));
  });

  it('renders the Arabic empty state when there are no ideas', async () => {
    callApi.mockResolvedValue({ ideas: [], hasMore: false, nextCursor: null });
    renderView();
    expect(await screen.findByText('لا توجد أفكار بعد')).toBeTruthy();
  });

  it('renders the retryable error state when the load fails', async () => {
    callApi.mockRejectedValue(new Error('network down'));
    renderView();
    expect(await screen.findByText('network down')).toBeTruthy();
  });
});

/** Answers each call when the test says so, so a slow first request can land after a fast second one. */
function deferredPages() {
  const calls: Array<{ status?: string; cursor?: unknown; resolve: (page: unknown) => void }> = [];
  callApi.mockImplementation((_action: string, input: { status?: string; cursor?: unknown }) =>
    new Promise((resolve) => { calls.push({ status: input.status, cursor: input.cursor, resolve }); }));
  return calls;
}

function chooseStatus(name: string) {
  fireEvent.click(screen.getByRole('combobox', { name: 'الحالة' }));
  fireEvent.click(screen.getByRole('option', { name }));
}

const cursor = { updatedAt: idea.updatedAt, id: idea.id };

describe('answers that arrive out of order', () => {
  beforeEach(() => {
    callApi.mockReset();
  });

  afterEach(cleanup);

  it('keeps the list of the current filter when the earlier filter answers last', async () => {
    const calls = deferredPages();
    renderView();
    chooseStatus('مرفوضة');
    await waitFor(() => expect(calls.map((call) => call.status)).toEqual([undefined, 'rejected']));

    await act(async () => calls[1]!.resolve({ ideas: [{ ...idea, id: 'new', title: 'Current filter' }], hasMore: false, nextCursor: null }));
    expect(await screen.findByText('Current filter')).toBeTruthy();

    await act(async () => calls[0]!.resolve({ ideas: [{ ...idea, id: 'old', title: 'Earlier filter' }], hasMore: false, nextCursor: null }));
    expect(screen.queryByText('Earlier filter')).toBeNull();
    expect(screen.getByText('Current filter')).toBeTruthy();
  });

  it('does not append a page of the earlier filter to the current list', async () => {
    const calls = deferredPages();
    renderView();
    await act(async () => calls[0]!.resolve({ ideas: [idea], hasMore: true, nextCursor: cursor }));
    fireEvent.click(await screen.findByRole('button', { name: 'تحميل المزيد' }));
    expect(calls[1]!.cursor).toEqual(cursor);

    chooseStatus('مرفوضة');
    await waitFor(() => expect(calls).toHaveLength(3));
    await act(async () => calls[2]!.resolve({ ideas: [{ ...idea, id: 'new', title: 'Current filter' }], hasMore: true, nextCursor: cursor }));
    await act(async () => calls[1]!.resolve({ ideas: [{ ...idea, id: 'old', title: 'Earlier page two' }], hasMore: false, nextCursor: null }));

    expect(screen.queryByText('Earlier page two')).toBeNull();
    // The current list keeps its own cursor and a button that is ready to use.
    expect((screen.getByRole('button', { name: 'تحميل المزيد' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
