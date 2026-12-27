// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@aqar/i18n';
import { setScope } from '@aqar/ui/shell/scope';

const service = vi.hoisted(() => ({
  fetchCampaigns: vi.fn(),
  fetchCampaignSignals: vi.fn(),
  fetchIcpProfiles: vi.fn(),
  fetchOfferSources: vi.fn(),
  fetchCampaign: vi.fn(),
  saveCampaign: vi.fn(),
  approveCampaign: vi.fn(),
  saveIcpProfile: vi.fn(),
}));
vi.mock('./campaignService', async (actual) => ({ ...(await actual<object>()), ...service }));

import { CampaignsView } from './CampaignsView';

const draft = (scope?: { market: string; place: string }) => ({
  campaign: { id: 'camp-1', name: 'North hotels', status: 'draft', country_code: 'EG', icp: scope ? { scope } : {}, settings: {} },
  steps: [{ channel: 'email', register: 'casual', subject: 'Hi', body: 'Hello', wait_days: 3 }],
  targets: [{ company_id: 'co-1' }],
});

beforeEach(() => {
  service.fetchCampaigns.mockResolvedValue([
    { id: 'camp-1', name: 'North hotels', status: 'draft', steps: 1, targets: 1, country_code: 'EG', timezone: 'Africa/Cairo' },
  ]);
  service.fetchCampaignSignals.mockResolvedValue([]);
  service.fetchIcpProfiles.mockResolvedValue([]);
  service.fetchOfferSources.mockResolvedValue([]);
  service.saveCampaign.mockResolvedValue({ id: 'camp-1' });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  setScope({ market: '', place: '' });
});

const open = () =>
  render(
    <I18nProvider initialLocale="en">
      <CampaignsView />
    </I18nProvider>,
  );

describe('campaigns and the market and place in the header', () => {
  it('lists the campaigns that reach the header, and offers all of them when none does', async () => {
    setScope({ market: 'hotels', place: 'eg:north' });
    service.fetchCampaigns.mockResolvedValue([]);
    open();
    await screen.findByText('No campaign reaches a company in this market and place.');
    expect(service.fetchCampaigns).toHaveBeenCalledWith({ market: 'hotels', place: 'eg:north' });
    expect(service.fetchCampaignSignals).toHaveBeenCalledWith({ market: 'hotels', place: 'eg:north' });
    fireEvent.click(screen.getByRole('button', { name: 'Show every campaign' }));
    await waitFor(() => expect(service.fetchCampaigns).toHaveBeenLastCalledWith({ market: '', place: '' }));
  });

  it('opens a draft against the audience it was drawn from and saves that market and place with it', async () => {
    setScope({ market: 'travel', place: '' });
    service.fetchCampaign.mockResolvedValue(draft({ market: 'hotels', place: 'eg:north' }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: /North hotels/ }));
    await screen.findByText('Its audience was drawn under another market or place than the one in the header.');
    expect(service.fetchCampaignSignals).toHaveBeenLastCalledWith({ market: 'hotels', place: 'eg:north' });
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    await waitFor(() =>
      expect(service.saveCampaign).toHaveBeenCalledWith(
        expect.objectContaining({ icp: expect.objectContaining({ scope: { market: 'hotels', place: 'eg:north' } }) }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Draw it from the header instead' }));
    await screen.findByText('Its audience is drawn from the market and place chosen in the header.');
    expect(service.fetchCampaignSignals).toHaveBeenLastCalledWith({ market: 'travel', place: '' });
  });

  it('draws a new campaign from the header', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'New campaign' }));
    await screen.findByText('Its audience is drawn from every market and place.');
    setScope({ market: 'hotels', place: '' });
    // An open campaign keeps its audience when the header changes.
    await screen.findByText('Its audience was drawn under another market or place than the one in the header.');
    expect(service.fetchCampaignSignals).toHaveBeenCalledTimes(1);
  });
});
