// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@aqar/i18n', () => {
  const useI18n = () => ({ locale: 'en', t: (key: string) => key });
  return { useI18n, useOptionalI18n: useI18n };
});

import { setScope } from '@aqar/ui/shell/scope';
import type { MarketPricing } from '../market-pricing/pricingService';
import { ProposalComposer } from './ProposalComposer';
import { startFromPains } from './fromPains';
import { daysLeft, packageOfferDiscount } from './packageOffer';
import type { Proposal, ProposalClient } from './proposalService';

const iso = (offset: number) => {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
};

const market: MarketPricing = {
  systems: [],
  unassignedPrices: 0,
  maxOfferPercent: 20,
  packages: [
    {
      id: 'pkg-whatsapp',
      sectorId: 'sec-hotels',
      code: 'whatsapp',
      nameAr: 'طلب بالواتساب',
      nameEn: 'WhatsApp requests',
      summaryAr: '',
      planId: 'start',
      addonIds: ['addon:seo-onpage', 'addon:integrations'],
      priceEgp: 19500,
      floorEgp: 15000,
      deliveryDays: 16,
      isActive: true,
      partsEgp: 21900,
      partsFloorEgp: 13000,
      savingEgp: 2400,
    },
  ],
  promotions: [
    {
      id: 'promo-first',
      sectorId: 'sec-hotels',
      packageId: null,
      code: 'first',
      nameAr: 'أول فنادق',
      kind: 'percent',
      value: 20,
      startsOn: iso(-1),
      endsOn: iso(5),
      maxUses: 3,
      uses: 0,
      conditionsAr: ['مايتجمعش مع عرض تاني'],
      state: 'running',
    },
    {
      id: 'promo-later',
      sectorId: 'sec-hotels',
      packageId: null,
      code: 'later',
      nameAr: 'الصيف',
      kind: 'percent',
      value: 10,
      startsOn: iso(30),
      endsOn: iso(60),
      maxUses: null,
      uses: 0,
      conditionsAr: [],
      state: 'upcoming',
    },
  ],
};

function client(save: ProposalClient['save']): ProposalClient {
  return {
    list: async () => ({ proposals: [], hasMore: false, nextCursor: null }),
    get: async () => ({}) as Proposal,
    save,
    issue: async () => ({}) as Proposal,
    decide: async () => ({}) as Proposal,
    revise: async () => ({}) as Proposal,
    createLink: async () => ({ token: '', link: { expiresAt: '', firstOpenedAt: null } }),
    revokeLink: async () => undefined,
    templates: async () => [],
    saveTemplate: async () => undefined,
    deleteTemplate: async () => undefined,
    market: async () => market,
  };
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        version: 1,
        plans: [
          {
            id: 'start',
            nameEn: 'Starter site',
            nameAr: 'موقع بداية',
            priceEgp: 12900,
            deliveryDays: 14,
            includesEn: [],
            includesAr: [],
          },
        ],
        addons: [
          { id: 'addon:seo-onpage', nameEn: 'On-page SEO', nameAr: 'سيو', priceEgp: 4000 },
          { id: 'addon:integrations', nameEn: 'Integrations', nameAr: 'ربط', priceEgp: 5000 },
        ],
      }),
    }),
  );
  setScope({ market: 'sec-hotels', place: '' });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setScope({ market: '', place: '' });
});

describe('a proposal priced from a market package and an offer', () => {
  it('works out the package saving and the offer the same way the server does', () => {
    const prices = new Map<string, number | null>([
      ['addon:seo-onpage', 4000],
      ['addon:integrations', 5000],
    ]);
    const deal = packageOfferDiscount({
      pkg: market.packages[0]!,
      promotion: market.promotions[0]!,
      tierPrice: 12900,
      addonPrices: prices,
      ar: true,
    });
    // 21,900 of parts sold at 19,500 saves 2,400; 20% of 19,500 is 3,900.
    expect(deal).toMatchObject({ amount: 6300, reason: 'باقة «طلب بالواتساب» + عرض «أول فنادق»', maxValidityDays: 5 });
    expect(
      packageOfferDiscount({ pkg: null, promotion: null, tierPrice: 12900, addonPrices: prices, ar: true }),
    ).toBeNull();
    expect(daysLeft('2027-01-01', new Date(2026, 11, 31))).toBe(1);
  });

  it('fills the plan and add-ons from the package, lists only running offers, and saves both ids', async () => {
    const save = vi.fn(async (_draft: Parameters<ProposalClient['save']>[0]) => ({}) as Proposal);
    render(<ProposalComposer client={client(save)} onBack={() => {}} onSaved={() => {}} />);

    // The shared Select is a button-based combobox, so it is driven the way a reader drives it.
    fireEvent.click(await screen.findByRole('combobox', { name: 'Market package' }));
    fireEvent.click(await screen.findByRole('option', { name: 'WhatsApp requests · 19,500' }));
    await waitFor(() => expect(screen.queryByRole('option', { name: 'No package' })).toBeNull());

    fireEvent.click(screen.getByRole('combobox', { name: 'Running offer' }));
    // The summer offer has not started, so only the running one is offered.
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['No offer', 'أول فنادق · 20%']);
    fireEvent.click(screen.getByRole('option', { name: 'أول فنادق · 20%' }));
    expect(screen.getByText('مايتجمعش مع عرض تاني')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Client name/), { target: { value: 'فندق البحر' } });
    await waitFor(() => expect(screen.getAllByText(/15,600/).length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => expect(save).toHaveBeenCalled());
    const draft = save.mock.calls[0]![0];
    expect(draft).toMatchObject({
      tierId: 'start',
      addonIds: ['addon:seo-onpage', 'addon:integrations'],
      packageId: 'pkg-whatsapp',
      promotionId: 'promo-first',
    });
    expect(draft.quote).toMatchObject({ subtotal: 21900, total: 15600, validityDays: 5 });
    expect(draft.quote.discount).toMatchObject({ kind: 'amount', value: 6300, amount: 6300 });
  });
});

describe('a proposal started from a client in CRM', () => {
  const published = {
    plans: [
      {
        id: 'start',
        nameEn: 'Starter site',
        nameAr: 'موقع بداية',
        priceEgp: 12900,
        deliveryDays: 14,
        includesEn: [],
        includesAr: [],
      },
      {
        id: 'dashboard',
        nameEn: 'Dashboard',
        nameAr: 'لوحة تحكم',
        priceEgp: 34000,
        deliveryDays: 25,
        includesEn: [],
        includesAr: [],
      },
    ],
    addons: [
      { id: 'addon:integrations', nameEn: 'Integrations', nameAr: 'ربط', priceEgp: 5000 },
      { id: 'addon:photography', nameEn: 'Photos', nameAr: 'تصوير', priceEgp: null },
    ],
  } as unknown as Parameters<typeof startFromPains>[1];
  const pains = [
    { id: 'p1', pain: 'مفيش موقع', state: 'confirmed' as const, service: { kind: 'plan' as const, id: 'start' } },
    {
      id: 'p2',
      pain: 'مفيش حجز مباشر',
      state: 'confirmed' as const,
      service: { kind: 'plan' as const, id: 'dashboard' },
    },
    {
      id: 'p3',
      pain: 'الواتساب متأخر',
      state: 'confirmed' as const,
      service: { kind: 'addon' as const, id: 'addon:integrations' },
    },
    {
      id: 'p4',
      pain: 'صور قديمة',
      state: 'confirmed' as const,
      service: { kind: 'addon' as const, id: 'addon:photography' },
    },
    {
      id: 'p5',
      pain: 'مفيش سيو',
      state: 'suspected' as const,
      service: { kind: 'addon' as const, id: 'addon:integrations' },
    },
    { id: 'p6', pain: 'نفاها', state: 'denied' as const, service: { kind: 'plan' as const, id: 'dashboard' } },
  ];

  it('requires a choice between distinct plans and includes priced add-ons for confirmed pains only', () => {
    expect(startFromPains(pains, published)).toEqual({
      tierId: null,
      planChoices: ['start', 'dashboard'],
      addonIds: ['addon:integrations'],
      from: ['مفيش موقع', 'مفيش حجز مباشر', 'الواتساب متأخر'],
      unpriced: ['صور قديمة'],
    });
    expect(
      startFromPains(
        pains.filter((pain) => pain.state !== 'confirmed'),
        published,
      ),
    ).toEqual({
      tierId: null,
      planChoices: [],
      addonIds: [],
      from: [],
      unpriced: [],
    });
  });

  it('fills the client name and the services, says where they came from, and saves the client', async () => {
    const save = vi.fn(async (_draft: Parameters<ProposalClient['save']>[0]) => ({}) as Proposal);
    const forCompany = vi.fn(async () => ({
      name: 'فندق النيل',
      pains: [
        {
          id: 'p3',
          pain: 'الواتساب متأخر',
          state: 'confirmed' as const,
          service: { kind: 'addon' as const, id: 'addon:integrations' },
        },
      ],
    }));
    setScope({ market: '', place: '' });
    render(
      <ProposalComposer
        client={{ ...client(save), forCompany }}
        companyId="c-9"
        onBack={() => {}}
        onSaved={() => {}}
      />,
    );
    expect(await screen.findByText(/Filled from pains the client confirmed: الواتساب متأخر/)).toBeTruthy();
    expect(forCompany).toHaveBeenCalledWith('c-9');
    expect(screen.getByLabelText<HTMLInputElement>(/Client name/).value).toBe('فندق النيل');
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]![0]).toMatchObject({
      clientName: 'فندق النيل',
      companyId: 'c-9',
      tierId: 'start',
      addonIds: ['addon:integrations'],
      packageId: null,
      promotionId: null,
    });
  });
});
