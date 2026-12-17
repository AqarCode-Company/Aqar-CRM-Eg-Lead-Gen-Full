// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { I18nProvider } from '../../../i18n/I18nContext';
import { ToastProvider } from '../../../components/feedback/ToastContext';

const getCompetitorDetail = vi.fn();
vi.mock('../../../firebase/AuthProvider', () => ({
  useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.com' } }),
}));
vi.mock('../../../services/competitorService', () => ({
  getCompetitorDetail: (...args: unknown[]) => getCompetitorDetail(...args),
  setCompetitorLastVerified: vi.fn(),
  removeCompanyWebsiteBuilder: vi.fn(),
}));
vi.mock('../../../services/crmService', () => ({
  listCompaniesByIds: vi.fn().mockResolvedValue([]),
}));

import { CompetitorDetailView } from '../CompetitorDetailView';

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
