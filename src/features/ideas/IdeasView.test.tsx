// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Idea } from '../../services/ideaService';

const listIdeas = vi.hoisted(() => vi.fn());
vi.mock('../../services/ideaService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/ideaService')>()),
  listIdeas,
}));
vi.mock('../../firebase/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'owner-1' } }) }));
vi.mock('../../services/crmService', () => ({ listOpportunities: vi.fn() }));

import { ToastProvider } from '../../components/feedback/ToastContext';
import { I18nProvider } from '../../i18n/I18nContext';
import { IdeasView } from './IdeasView';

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

/** Answers each call when the test says so, so a slow first request can land after a fast second one. */
function deferredPages() {
  const calls: Array<{ status?: string; cursor?: unknown; resolve: (page: unknown) => void }> = [];
  listIdeas.mockImplementation((input: { status?: string; cursor?: unknown }) =>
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
    listIdeas.mockReset();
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
