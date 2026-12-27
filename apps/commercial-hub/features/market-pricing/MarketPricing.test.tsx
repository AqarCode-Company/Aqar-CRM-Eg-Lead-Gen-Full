// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi, fetchScopeOptions: vi.fn(), fetchRecordCard: vi.fn() }));

import { setScope } from '@aqar/ui/shell/scope';
import { MarketPricingView } from './MarketPricingView';
import type { MarketPricing } from './pricingService';

const data: MarketPricing = {
  systems: [
    {
      id: 's-engine',
      code: 'booking_engine',
      nameAr: 'محرك الحجز',
      nameEn: 'Booking engine',
      stance: 'build',
      service: { id: 'store', nameAr: 'متجر', nameEn: 'Store', priceEgp: 39000, unit: 'one_time' },
      units: [{ unit: 'one_time', count: 3, min: 15000, median: 30000, max: 60000 }],
      foreign: [{ unit: 'monthly', currency: 'USD', amount: 150, competitor: 'Far Co' }],
      position: 'middle',
      competitorsPriced: 4,
      competitorsOnRequest: 1,
      competitorsFree: 0,
      offers: [{ competitor: 'Ezi', packageName: 'Plus', amount: 349, regular: 699, currency: 'EGP', unit: 'monthly', endsOn: null, ended: false }],
      prices: [
        { id: 'po-1', competitorId: 'c-po-1', competitor: 'Ezi', packageName: 'Plus', unit: 'monthly', min: 349, max: null, currency: 'EGP', regular: 699, conditions: null, sourceUrl: 'https://example.test/prices', observedOn: '2026-12-17', status: 'verified' },
        { id: 'po-2', competitorId: 'c-po-2', competitor: 'Quiet Co', packageName: null, unit: 'on_request', min: null, max: null, currency: null, regular: null, conditions: null, sourceUrl: null, observedOn: '2026-12-17', status: 'unverified' },
      ],
    },
    {
      id: 's-tax',
      code: 'tax_receipt',
      nameAr: 'الإيصال الإلكتروني',
      nameEn: 'E-receipt',
      stance: 'connect',
      service: null,
      units: [],
      foreign: [],
      position: null,
      competitorsPriced: 0,
      competitorsOnRequest: 0,
      competitorsFree: 0,
      offers: [],
      prices: [],
    },
  ],
  unassignedPrices: 14,
  packages: [
    { id: 'pkg-1', sectorId: 'hotels', code: 'whatsapp', nameAr: 'حجز واتساب', nameEn: 'WhatsApp booking', summaryAr: '', planId: 'start', addonIds: ['multilang'], priceEgp: 19500, floorEgp: 15000, deliveryDays: 16, isActive: true, partsEgp: 21900, partsFloorEgp: 13000, savingEgp: 2400 },
  ],
  promotions: [
    { id: 'pr-1', sectorId: 'hotels', packageId: 'pkg-1', code: 'coast-2027', nameAr: 'موسم الساحل', kind: 'percent', value: 10, startsOn: '2027-03-01', endsOn: '2027-04-30', maxUses: 5, uses: 1, conditionsAr: ['دفع مقدم 50%'], state: 'upcoming' },
  ],
  maxOfferPercent: 20,
};

const show = () =>
  render(
    <I18nProvider initialLocale="en">
      <MarketPricingView />
    </I18nProvider>,
  );

beforeEach(() => {
  callApi.mockReset();
  setScope({ market: '', place: '' });
});
afterEach(cleanup);

describe('market prices', () => {
  it('asks for a market before it loads anything', () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: 'Market prices' })).toBeTruthy();
    expect(screen.getByText('Choose a market first')).toBeTruthy();
    expect(callApi).not.toHaveBeenCalled();
  });

  it('compares our price with the market in the same unit and shows packages and offers', async () => {
    callApi.mockResolvedValue(data);
    setScope({ market: 'hotels', place: '' });
    show();
    await screen.findByText('Booking engine');
    expect(callApi).toHaveBeenCalledWith('market-pricing-map', { market: 'hotels' });
    const figures = screen.getByRole('group', { name: 'Market figures' });
    expect(figures.textContent).toContain('Services with prices1');
    expect(screen.getByText('Within the market')).toBeTruthy();
    expect(screen.getByText(/From 15,000 EGP · Middle 30,000 EGP · To 60,000 EGP/)).toBeTruthy();
    expect(screen.getByText(/Far Co 150 USD \(Monthly\)/)).toBeTruthy();
    expect(screen.getByText(/Ezi \(Plus\) 349 instead of 699/)).toBeTruthy();
    expect(screen.getByText('Not sold yet')).toBeTruthy();
    expect(screen.getByText(/14 prices are not tied to a service/)).toBeTruthy();
    expect(screen.getByText(/Client saves 2,400 EGP/)).toBeTruthy();
    expect(screen.getByText(/Services one by one 21,900 EGP/)).toBeTruthy();
    expect(screen.getByText('Upcoming')).toBeTruthy();
    expect(screen.getByText(/1 of 5 clients/)).toBeTruthy();
    expect(screen.getByText('One offer takes at most 20%.')).toBeTruthy();
  });

  it('says so when the prices cannot load', async () => {
    callApi.mockRejectedValue(new Error('down'));
    setScope({ market: 'hotels', place: '' });
    show();
    expect(await screen.findByText('We could not load the prices. Try again.')).toBeTruthy();
  });
});
