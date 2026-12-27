import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';
import { setScope } from '@aqar/ui/shell/scope';

const { fetchBoardData, listContactsPage } = vi.hoisted(() => ({ fetchBoardData: vi.fn(), listContactsPage: vi.fn() }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: 'ws-1' } }) }));
vi.mock('./crmService', () => ({ fetchBoardData, listContactsPage, transitionOpportunityStage: vi.fn() }));

const { ContactsView } = await import('../contacts/ContactsView');
const { OpportunitiesView } = await import('../opportunities/OpportunitiesView');

const noop = () => {};
const refs = { sectors: [], pipelineStages: [], countries: [], regions: [], sources: [], tags: [] };

describe('the CRM lists and the market and place chosen in the header', () => {
  afterEach(() => {
    cleanup();
    setScope({ market: '', place: '' });
  });

  it.each<[string, () => unknown[], ReactNode]>([
    [
      'opportunities',
      () => fetchBoardData.mock.lastCall as unknown[],
      <OpportunitiesView
        key="opportunities"
        refs={refs as never}
        timezone="Africa/Cairo"
        onSelectCompany={noop}
        onDataChanged={noop}
        refreshTick={0}
      />,
    ],
    [
      'contacts',
      () => listContactsPage.mock.lastCall as unknown[],
      <ContactsView key="contacts" onSelectCompany={noop} refreshTick={0} />,
    ],
  ])('reads %s inside them, and offers the way out of an empty list', async (_name, lastCall, view) => {
    fetchBoardData.mockResolvedValue({ opportunities: [], companies: [], counts: {} });
    listContactsPage.mockResolvedValue({ items: [], companyNames: {}, totalCount: 0, hasMore: false, nextCursor: null });
    setScope({ market: 'hotels', place: 'eg:north' });
    render(
      <I18nProvider>
        <ToastProvider>{view}</ToastProvider>
      </I18nProvider>,
    );
    const everywhere = await screen.findByRole('button', { name: 'عرض كل الأسواق والأماكن' });
    expect(lastCall()[1]).toMatchObject({ market: 'hotels', place: 'eg:north' });
    fireEvent.click(everywhere);
    await waitFor(() => expect(lastCall()[1]).toMatchObject({ market: '', place: '' }));
  });
});
