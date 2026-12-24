import { cleanup, render, screen } from '@testing-library/react';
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
