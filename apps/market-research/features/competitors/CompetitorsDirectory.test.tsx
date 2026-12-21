import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';
import type { Competitor } from './types';

const listCompetitorsPage = vi.hoisted(() => vi.fn());
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.com' } }),
}));
vi.mock('./competitorService', () => ({
  listCompetitorsPage: (...args: unknown[]) => listCompetitorsPage(...args),
  createCompetitor: vi.fn(),
  archiveCompetitor: vi.fn(),
}));

const { CompetitorsView } = await import('./CompetitorsView');

const row = (id: string, name: string): Competitor => ({
  id,
  ownerId: 'ws-1',
  nameAr: name,
  nameEn: null,
  displayName: name,
  normalizedName: name,
  competitorType: 'agency',
  classification: 'direct',
  positioning: null,
  status: 'active',
  city: 'القاهرة',
  countryCode: 'EG',
  website: null,
  notes: null,
  lastVerifiedAt: null,
  importBatchId: null,
  isDeleted: false,
  createdAt: null,
  updatedAt: null,
});

function renderView() {
  return render(
    <I18nProvider>
      <ToastProvider>
        <CompetitorsView onOpenCompetitor={() => {}} refreshTick={0} />
      </ToastProvider>
    </I18nProvider>,
  );
}

describe('migrated competitor directory', () => {
  beforeEach(() => {
    listCompetitorsPage.mockReset();
  });

  afterEach(cleanup);

  it('lists what the server returned', async () => {
    listCompetitorsPage.mockResolvedValue({
      items: [row('cmp-1', 'وكالة النيل'), row('cmp-2', 'D-Eclare')],
      totalCount: 2,
      page: 1,
      pageSize: 25,
      hasMore: false,
    });
    renderView();
    expect(await screen.findByText('وكالة النيل')).toBeTruthy();
    expect(screen.getByText('D-Eclare')).toBeTruthy();
  });

  it('asks the server for the searched page rather than filtering rows itself', async () => {
    listCompetitorsPage.mockResolvedValue({
      items: [row('cmp-1', 'وكالة النيل')],
      totalCount: 1,
      page: 1,
      pageSize: 25,
      hasMore: false,
    });
    renderView();
    await waitFor(() => expect(listCompetitorsPage).toHaveBeenCalled());
    const search = screen.getByPlaceholderText('ابحث بالاسم أو المدينة أو الموقع');
    fireEvent.change(search, { target: { value: 'النيل' } });
    await waitFor(() =>
      expect(listCompetitorsPage).toHaveBeenLastCalledWith(
        'ws-1',
        expect.objectContaining({ search: 'النيل', page: 1 }),
      ),
    );
  });

  it('shows the empty state when the workspace has no competitors', async () => {
    listCompetitorsPage.mockResolvedValue({
      items: [],
      totalCount: 0,
      page: 1,
      pageSize: 25,
      hasMore: false,
    });
    renderView();
    expect(await screen.findByText('لا يوجد منافسون بعد')).toBeTruthy();
  });
});
