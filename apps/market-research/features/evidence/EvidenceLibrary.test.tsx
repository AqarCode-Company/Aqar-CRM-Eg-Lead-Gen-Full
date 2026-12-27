// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: 'ws-1' } }) }));

import { EvidenceLibraryView } from './EvidenceLibraryView';

const source = {
  id: 'src-1', url: 'https://example.com/prices', title: 'Price page', sourceType: 'competitor_page', publisher: null,
  notes: null, fetchedAt: null, createdAt: '2026-12-01', updatedAt: '2026-12-01', citationCount: 0, citations: [],
};
const collections: Record<string, Array<{ id: string; data: Record<string, unknown> }>> = {
  competitors: [
    { id: 'c-1', data: { displayName: 'Booking Agency' } },
    { id: 'c-2', data: { displayName: 'Removed', isDeleted: true } },
  ],
  competitorPricingObservations: [{ id: 'p-1', data: { competitorId: 'c-1', packageName: 'Gold' } }],
};
let sources = [source];
const changed = {
  url: 'https://example.com/prices', changedAt: '2026-12-27T01:00:00Z', before: ['12000 EGP'], now: ['14500 EGP'],
  records: [{ kind: 'price', name: 'Booking Agency · Gold', competitorId: 'c-1' }],
};
let changes: Array<typeof changed> = [];

beforeEach(() => {
  sources = [source];
  changes = [];
  callApi.mockReset().mockImplementation(async (action: string, body: { collection?: string }) => {
    if (action === 'evidence-library-page') return { sources, summary: { sources: sources.length } };
    if (action === 'page-changes') return { pages: changes };
    if (action === 'query') return { docs: collections[body.collection ?? ''] ?? [] };
    return { alreadyLinked: false };
  });
});
afterEach(cleanup);

const open = (locale: 'ar' | 'en') =>
  render(<I18nProvider initialLocale={locale}><ToastProvider><EvidenceLibraryView /></ToastProvider></I18nProvider>);
const pages = () => callApi.mock.calls.filter(([action]) => action === 'evidence-library-page').map(([, body]) => body);

describe('the evidence library', () => {
  it('cites a record chosen by name, with the competitor a price belongs to', async () => {
    open('en');
    fireEvent.click(await screen.findByRole('button', { name: 'Cite' }));
    const dialog = await screen.findByRole('dialog');
    const pick = async (index: number, option: string) => {
      const boxes = Array.from(dialog.querySelectorAll('[role="combobox"]'));
      fireEvent.click(boxes[index] as Element);
      fireEvent.click(await screen.findByRole('option', { name: option }));
    };
    await pick(0, 'Price');
    await waitFor(() => expect(callApi).toHaveBeenCalledWith('query', expect.objectContaining({ collection: 'competitorPricingObservations' })));
    await screen.findByText('Choose the record');
    await pick(1, 'Booking Agency · Gold');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(callApi).toHaveBeenCalledWith('evidence-link-save', { sourceId: 'src-1', entityType: 'pricing', entityId: 'p-1', capabilityKey: undefined }),
    );
  });

  it('shows a page whose figures moved, and drops it once it was checked', async () => {
    changes = [changed];
    open('en');
    expect(await screen.findByText('12,000 EGP')).toBeTruthy();
    expect(screen.getByText('14,500 EGP')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Booking Agency · Gold' }).getAttribute('href')).toContain('/competitors/c-1');
    fireEvent.click(screen.getByRole('button', { name: 'I checked it' }));
    await waitFor(() => expect(callApi).toHaveBeenCalledWith('page-change-review', { url: changed.url }));
    await waitFor(() => expect(screen.queryByText('Pages that changed')).toBeNull());
  });

  it('keeps the page on the list when the review was refused', async () => {
    changes = [changed];
    open('en');
    const check = await screen.findByRole('button', { name: 'I checked it' });
    callApi.mockRejectedValueOnce(new Error('refused'));
    fireEvent.click(check);
    await waitFor(() => expect(callApi).toHaveBeenCalledWith('page-change-review', { url: changed.url }));
    expect(await screen.findByText('14,500 EGP')).toBeTruthy();
  });

  it('shows the source type in Arabic, not the stored value', async () => {
    open('ar');
    expect(await screen.findByText(/صفحة منافس/)).toBeTruthy();
    expect(screen.queryByText(/competitor_page/)).toBeNull();
  });

  it('asks once for a typed word, and offers the sources past the first page', async () => {
    sources = Array.from({ length: 50 }, (_, index) => ({ ...source, id: `src-${index}` }));
    open('en');
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(pages().at(-1)).toMatchObject({ limit: 100 }));

    const before = pages().length;
    const search = screen.getByPlaceholderText('Search url, title or publisher');
    for (const value of ['p', 'pr', 'price']) fireEvent.change(search, { target: { value } });
    await waitFor(() => expect(pages().at(-1)).toMatchObject({ search: 'price', limit: 50 }));
    expect(pages().slice(before).every((body) => body.search === 'price')).toBe(true);
  });
});
