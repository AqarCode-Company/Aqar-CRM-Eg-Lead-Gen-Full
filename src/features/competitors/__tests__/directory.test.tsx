// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { I18nProvider } from '../../../i18n/I18nContext';
import { ToastProvider } from '../../../components/feedback/ToastContext';

const listCompetitorsPage = vi.fn();
vi.mock('../../../firebase/AuthProvider', () => ({
  useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.com' } }),
}));
vi.mock('../../../services/competitorService', () => ({
  listCompetitorsPage: (...args: unknown[]) => listCompetitorsPage(...args),
  createCompetitor: vi.fn(),
  archiveCompetitor: vi.fn(),
}));

import { CompetitorsView } from '../CompetitorsView';

const row = (id: string, name: string) => ({
  id,
  ownerId: 'ws-1',
  nameAr: name,
  nameEn: null,
  displayName: name,
  normalizedName: name,
  competitorType: 'agency' as const,
  classification: 'direct' as const,
  positioning: null,
  status: 'active' as const,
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

const renderView = () =>
  render(
    <I18nProvider>
      <ToastProvider>
        <CompetitorsView onOpenCompetitor={() => {}} refreshTick={0} />
      </ToastProvider>
    </I18nProvider>,
  );

afterEach(() => {
  cleanup();
  listCompetitorsPage.mockReset();
});

describe('competitor directory', () => {
  it('lists what the server returned', async () => {
    listCompetitorsPage.mockResolvedValue({
      items: [row('cmp-1', 'وكالة النيل'), row('cmp-2', 'D-Eclare')],
      totalCount: 2,
      page: 1,
      pageSize: 25,
      hasMore: false,
    });
    renderView();
    await waitFor(() => expect(screen.getByText('وكالة النيل')).toBeTruthy());
    expect(screen.getByText('D-Eclare')).toBeTruthy();
  });

  it('asks the server for the page rather than filtering rows itself', async () => {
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

  it('sends the status filter to the server and resets to page one', async () => {
    listCompetitorsPage.mockResolvedValue({
      items: [row('cmp-1', 'وكالة النيل')],
      totalCount: 1,
      page: 1,
      pageSize: 25,
      hasMore: false,
    });
    renderView();
    await waitFor(() => expect(listCompetitorsPage).toHaveBeenCalled());
    const status = screen.getByLabelText('تصفية حسب الحالة');
    fireEvent.click(status);
    await waitFor(() => expect(screen.getByText('تحت المراقبة')).toBeTruthy());
    fireEvent.click(screen.getByText('تحت المراقبة'));
    await waitFor(() =>
      expect(listCompetitorsPage).toHaveBeenLastCalledWith(
        'ws-1',
        expect.objectContaining({ status: 'watch', page: 1 }),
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
    await waitFor(() => expect(screen.getByText('لا يوجد منافسون بعد')).toBeTruthy());
  });
});
