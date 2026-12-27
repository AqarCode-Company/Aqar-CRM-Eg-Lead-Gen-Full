import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { setScope } from '@aqar/ui/shell/scope';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));

const { OpportunityDiscoveryView } = await import('./OpportunityDiscoveryView');

const page = (titles: string[]) => ({
  ideas: titles.map((title, index) => ({ id: `idea-${index}`, title, summary: null, sector: null, evaluation: null })),
  hasMore: false,
  nextCursor: null,
});

beforeEach(() => {
  callApi.mockImplementation(async (action: string, input: { market?: string }) => {
    if (action === 'query') return { docs: [] };
    return page(input.market ? [] : ['Booking page for small hotels']);
  });
});
afterEach(() => {
  cleanup();
  callApi.mockReset();
  setScope({ market: '', place: '' });
});

const open = () =>
  render(
    <I18nProvider initialLocale="en">
      <OpportunityDiscoveryView />
    </I18nProvider>,
  );

describe('opportunity discovery', () => {
  it('reads the validated ideas of the market and place in the header, and offers all when none is there', async () => {
    setScope({ market: 'hotels', place: 'eg:north' });
    open();
    await screen.findByText('No candidate in this market and place.');
    expect(callApi).toHaveBeenCalledWith(
      'ideas-page',
      expect.objectContaining({ status: 'validated', market: 'hotels', place: 'eg:north' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show every candidate' }));
    await screen.findByText('Booking page for small hotels');
    await waitFor(() =>
      expect(callApi).toHaveBeenLastCalledWith('ideas-page', expect.not.objectContaining({ market: expect.anything() })),
    );
  });

  it('reads every validated idea when the header names no market or place', async () => {
    open();
    await screen.findByText('Booking page for small hotels');
    expect(callApi).toHaveBeenCalledWith('ideas-page', { status: 'validated', limit: 50, cursor: null });
  });
});
