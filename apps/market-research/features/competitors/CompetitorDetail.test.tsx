// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { I18nProvider } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';

// One object, as the provider gives: a new one each render would read the record again each time.
const user = vi.hoisted(() => ({ uid: 'ws-1', email: 'owner@example.com' }));
const getCompetitorDetail = vi.fn();
const addPricingObservation = vi.fn();
const updateCompetitor = vi.fn();
const setCompetitorMarkets = vi.fn();
const fetchScopeOptions = vi.hoisted(() => vi.fn(async () => ({ markets: [] as unknown[], countries: [], regions: [] })));
vi.mock('@aqar/api-client', async (actual) => ({ ...(await actual<object>()), fetchScopeOptions }));
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ user }),
}));
vi.mock('./competitorService', () => ({
  getCompetitorDetail: (...args: unknown[]) => getCompetitorDetail(...args),
  addPricingObservation: (...args: unknown[]) => addPricingObservation(...args),
  updateCompetitor: (...args: unknown[]) => updateCompetitor(...args),
  setCompetitorMarkets: (...args: unknown[]) => setCompetitorMarkets(...args),
  setCompetitorLastVerified: vi.fn(),
  removeCompanyWebsiteBuilder: vi.fn(),
}));
vi.mock('./companies', () => ({
  listCompaniesByIds: vi.fn().mockResolvedValue([]),
}));

import { CompetitorDetailView } from './CompetitorDetailView';

const detail = {
  competitor: {
    id: 'cmp-1',
    ownerId: 'ws-1',
    nameAr: 'وكالة النيل',
    nameEn: null,
    displayName: 'وكالة النيل',
    normalizedName: 'وكاله النيل',
    competitorType: 'agency',
    classification: 'direct',
    positioning: null,
    status: 'active',
    city: 'الإسكندرية',
    countryCode: 'EG',
    website: null,
    notes: null,
    lastVerifiedAt: null,
    importBatchId: null,
    isDeleted: false,
    createdAt: null,
    updatedAt: null,
  },
  services: [
    {
      id: 'svc-1',
      ownerId: 'ws-1',
      competitorId: 'cmp-1',
      nameAr: 'موقع بحجز',
      nameEn: null,
      category: null,
      description: null,
      targetAudience: null,
      deliveryModel: 'غير معلن',
      markets: [],
      features: [],
      differentiators: null,
      pricingModel: 'دفعة واحدة',
      capabilityFlags: { bookingEngine: { state: 'yes', note: null, label: 'محرك حجز مباشر' } },
      sourceUrl: null,
      verifiedAt: null,
      sortOrder: 0,
    },
  ],
  marketPresence: [],
  digitalPresence: null,
  techClaims: [],
  pricingObservations: [],
  reviews: [],
  companyLinks: [],
  findings: [],
  evidence: [
    { id: 'ev-1', url: 'https://example.com/nile', title: 'صفحة الوكالة', sourceType: 'website', fetchedAt: null },
  ],
};

afterEach(() => {
  cleanup();
  getCompetitorDetail.mockReset();
  updateCompetitor.mockReset();
  setCompetitorMarkets.mockReset();
  // The provider keeps the chosen language, and the next test reads the screen in Arabic.
  localStorage.clear();
});

describe('competitor record', () => {
  it('renders the six sections and the stored values', async () => {
    getCompetitorDetail.mockResolvedValue(detail);
    render(
      <I18nProvider>
        <ToastProvider>
          <CompetitorDetailView competitorId="cmp-1" onBack={() => {}} refreshTick={0} />
        </ToastProvider>
      </I18nProvider>,
    );
    await waitFor(() => expect(screen.getByText('وكالة النيل')).toBeTruthy());
    for (const tab of ['الخدمات والأسعار', 'الحضور السوقي', 'الحضور الرقمي', 'المصادر الموثقة', 'الملاحظات والفرص', 'شركات مرتبطة']) {
      expect(screen.getByText(tab)).toBeTruthy();
    }
    expect(screen.getByText(/محرك حجز مباشر/)).toBeTruthy();
  });

  it('marks the newest price of a package when its page changed, and not the older one', async () => {
    const price = { id: 'p-2', ownerId: 'ws-1', competitorId: 'cmp-1', serviceId: null, pricingModel: null, packageName: 'Gold', amountMin: 12000, amountMax: null, currency: 'EGP', billingPeriod: null, conditions: null, rawText: null, sourceUrl: 'https://example.com/prices', observedAt: null, verificationStatus: 'unverified', pageChanged: true, pageGone: false };
    getCompetitorDetail.mockResolvedValue({ ...detail, pricingObservations: [price, { ...price, id: 'p-1', amountMin: 9000 }] });
    render(
      <I18nProvider>
        <ToastProvider>
          <CompetitorDetailView competitorId="cmp-1" onBack={() => {}} refreshTick={0} />
        </ToastProvider>
      </I18nProvider>,
    );
    fireEvent.click(await screen.findByText('الخدمات والأسعار'));
    expect(await screen.findAllByRole('link', { name: 'صفحته اتغيرت' })).toHaveLength(1);
  });

  it('shows the evidence when its tab is opened', async () => {
    getCompetitorDetail.mockResolvedValue(detail);
    render(
      <I18nProvider>
        <ToastProvider>
          <CompetitorDetailView competitorId="cmp-1" onBack={() => {}} refreshTick={0} />
        </ToastProvider>
      </I18nProvider>,
    );
    await waitFor(() => expect(screen.getByText('المصادر الموثقة')).toBeTruthy());
    fireEvent.click(screen.getByText('المصادر الموثقة'));
    await waitFor(() => expect(screen.getByText('صفحة الوكالة')).toBeTruthy());
  });

  it('records a price read today, verified only when it links to its page', async () => {
    getCompetitorDetail.mockResolvedValue(detail);
    addPricingObservation.mockResolvedValue('price-1');
    render(
      <I18nProvider initialLocale="en">
        <ToastProvider>
          <CompetitorDetailView competitorId="cmp-1" onBack={() => {}} refreshTick={0} />
        </ToastProvider>
      </I18nProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Record a price' }));
    await screen.findByRole('dialog');
    const type = (name: RegExp, value: string) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
    type(/Price from/, '9000');
    type(/Up to/, '100');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(/second no lower than the first/);
    expect(addPricingObservation).not.toHaveBeenCalled();

    type(/Up to/, '');
    type(/Link to the price page/, 'https://example.com/prices');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(addPricingObservation).toHaveBeenCalledWith(
        'ws-1',
        'cmp-1',
        expect.objectContaining({ amountMin: 9000, amountMax: null, currency: 'EGP', verificationStatus: 'verified' }),
        'owner@example.com',
      ),
    );
    localStorage.clear();
  });

  it('corrects a competitor and saves only what changed, with its values before', async () => {
    getCompetitorDetail.mockResolvedValue(detail);
    updateCompetitor.mockResolvedValue(undefined);
    render(
      <I18nProvider initialLocale="en">
        <ToastProvider>
          <CompetitorDetailView competitorId="cmp-1" onBack={() => {}} refreshTick={0} />
        </ToastProvider>
      </I18nProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    const save = within(dialog).getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    // Nothing changed yet, so there is nothing to save.
    expect(save.disabled).toBe(true);
    expect((within(dialog).getByRole('textbox', { name: 'City' }) as HTMLInputElement).value).toBe('الإسكندرية');
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'City' }), { target: { value: 'القاهرة' } });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Website' }), { target: { value: ' https://nile.example ' } });
    fireEvent.click(save);
    await waitFor(() =>
      expect(updateCompetitor).toHaveBeenCalledWith(
        'ws-1',
        'cmp-1',
        { city: 'القاهرة', website: 'https://nile.example' },
        'owner@example.com',
        { city: 'الإسكندرية', website: null },
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(getCompetitorDetail).toHaveBeenCalledTimes(2);
  });

  it('records the markets a competitor works in, and only them when nothing else changed', async () => {
    getCompetitorDetail.mockResolvedValue({ ...detail, markets: [] });
    setCompetitorMarkets.mockResolvedValue([]);
    fetchScopeOptions.mockResolvedValueOnce({
      markets: [
        { id: 'proptech', nameAr: 'تقنية عقارية', nameEn: 'PropTech', parentId: null },
        { id: 'hotels', nameAr: 'فنادق', nameEn: 'Hotels', parentId: 'proptech' },
      ],
      countries: [],
      regions: [],
    });
    render(
      <I18nProvider initialLocale="en">
        <ToastProvider>
          <CompetitorDetailView competitorId="cmp-1" onBack={() => {}} refreshTick={0} />
        </ToastProvider>
      </I18nProvider>,
    );
    expect(await screen.findByText(/every market \(none recorded\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'PropTech › Hotels' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(setCompetitorMarkets).toHaveBeenCalledWith('cmp-1', ['hotels']));
    expect(updateCompetitor).not.toHaveBeenCalled();
  });

  it('keeps the edit open with its reason when the save is refused', async () => {
    getCompetitorDetail.mockResolvedValue(detail);
    updateCompetitor.mockRejectedValue(new Error('Refused by the server'));
    render(
      <I18nProvider initialLocale="en">
        <ToastProvider>
          <CompetitorDetailView competitorId="cmp-1" onBack={() => {}} refreshTick={0} />
        </ToastProvider>
      </I18nProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Notes' }), { target: { value: 'Raised prices' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateCompetitor).toHaveBeenCalled());
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect((within(dialog).getByRole('textbox', { name: 'Notes' }) as HTMLTextAreaElement).value).toBe('Raised prices');
  });

  it('says a section is empty rather than drawing it', async () => {
    getCompetitorDetail.mockResolvedValue(detail);
    render(
      <I18nProvider>
        <ToastProvider>
          <CompetitorDetailView competitorId="cmp-1" onBack={() => {}} refreshTick={0} />
        </ToastProvider>
      </I18nProvider>,
    );
    await waitFor(() => expect(screen.getByText('الحضور السوقي')).toBeTruthy());
    fireEvent.click(screen.getByText('الحضور السوقي'));
    await waitFor(() => expect(screen.getByText('لا يوجد حضور سوقي مسجل')).toBeTruthy());
  });
});
