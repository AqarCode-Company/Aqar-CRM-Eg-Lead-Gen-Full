import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';
import { setScope } from '@aqar/ui/shell/scope';
import type { Competitor } from './types';

const listCompetitorsPage = vi.hoisted(() => vi.fn());
const createCompetitor = vi.hoisted(() => vi.fn());
const archiveCompetitor = vi.hoisted(() => vi.fn());
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.com' } }),
}));
vi.mock('./competitorService', () => ({
  listCompetitorsPage: (...args: unknown[]) => listCompetitorsPage(...args),
  createCompetitor: (...args: unknown[]) => createCompetitor(...args),
  archiveCompetitor: (...args: unknown[]) => archiveCompetitor(...args),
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
        <CompetitorsView onOpenScreen={() => {}} onOpenCompetitor={() => {}} refreshTick={0} />
      </ToastProvider>
    </I18nProvider>,
  );
}

describe('migrated competitor directory', () => {
  beforeEach(() => {
    listCompetitorsPage.mockReset();
  });

  afterEach(() => {
    cleanup();
    setScope({ market: '', place: '' });
  });

  it('reads the market and place chosen in the header, and offers the way out when nobody works there', async () => {
    listCompetitorsPage.mockResolvedValue({ items: [], totalCount: 0, page: 1, pageSize: 25, hasMore: false });
    setScope({ market: 'hotels', place: 'luxor' });
    renderView();
    const everywhere = await screen.findByRole('button', { name: 'عرض كل المجالات والأماكن' });
    expect(listCompetitorsPage).toHaveBeenLastCalledWith(
      'ws-1',
      expect.objectContaining({ place: 'luxor', market: 'hotels' }),
    );
    // The market narrows competitors too now (BR-71), so the way out clears both.
    fireEvent.click(everywhere);
    await waitFor(() =>
      expect(listCompetitorsPage).toHaveBeenLastCalledWith('ws-1', expect.objectContaining({ place: '', market: '' })),
    );
    expect(new URL(window.location.href).searchParams.get('market')).toBeNull();
  });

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

/**
 * The retry on a failed read asks the server again.
 *
 * The handler used to be `setSearch((value) => `${value}`)`, which assigns the query to itself:
 * React bails out of the re-render, the effect never re-runs, and the button the error state now
 * draws would have been a control that does nothing. A failed read is not a filter change, so the
 * retry bumps its own counter and the effect depends on it.
 */
describe('the competitor directory after a failed read', () => {
  beforeEach(() => {
    listCompetitorsPage.mockReset();
  });

  afterEach(cleanup);

  it('asks the server again when the retry control is pressed', async () => {
    listCompetitorsPage.mockRejectedValueOnce(new Error('تعذر قراءة المنافسين'));
    listCompetitorsPage.mockResolvedValue({
      items: [row('cmp-1', 'وكالة النيل')],
      totalCount: 1,
      page: 1,
      pageSize: 25,
      hasMore: false,
    });

    renderView();

    fireEvent.click(await screen.findByRole('button', { name: 'إعادة المحاولة' }));

    await waitFor(() => expect(listCompetitorsPage).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('وكالة النيل')).toBeTruthy();
  });
});

describe('writing from the competitor directory', () => {
  beforeEach(() => {
    createCompetitor.mockReset();
    archiveCompetitor.mockReset();
    listCompetitorsPage.mockReset().mockResolvedValue({
      items: [row('cmp-1', 'وكالة النيل')],
      totalCount: 1,
      page: 1,
      pageSize: 25,
      hasMore: false,
    });
  });

  afterEach(cleanup);

  it('reads the list again once a competitor is archived', async () => {
    archiveCompetitor.mockResolvedValue(undefined);
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'أرشفة' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'أرشفة' }));
    await waitFor(() => expect(archiveCompetitor).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(listCompetitorsPage).toHaveBeenCalledTimes(2));
  });

  it('keeps the dialog and what was typed when the save is refused, and asks for a name first', async () => {
    createCompetitor.mockRejectedValue(new Error('refused'));
    renderView();
    fireEvent.click(await screen.findByRole('button', { name: 'إضافة منافس' }));
    const dialog = await screen.findByRole('dialog');
    const save = within(dialog).getByRole('button', { name: 'حفظ' });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    const name = dialog.querySelector('input') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'وكالة جديدة' } });
    fireEvent.click(save);
    await waitFor(() => expect(createCompetitor).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('refused')).toBeTruthy();
    expect((screen.getByRole('dialog').querySelector('input') as HTMLInputElement).value).toBe('وكالة جديدة');
  });
});
