// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { I18nProvider } from '../../../i18n/I18nContext';
import { ToastProvider } from '../../../components/feedback/ToastContext';

const listCompetitors = vi.fn();
const compareCompetitors = vi.fn();
// A stable user object: a fresh one on every render would re-run the load effect on each render
// and put the picker back into its skeleton, which no real render does.
const mockUser = { uid: 'ws-1', email: 'owner@example.com' };
vi.mock('../../../firebase/AuthProvider', () => ({
  useAuth: () => ({ user: mockUser }),
}));
vi.mock('../../../services/competitorService', () => ({
  listCompetitors: (...args: unknown[]) => listCompetitors(...args),
  compareCompetitors: (...args: unknown[]) => compareCompetitors(...args),
}));

import { CompetitorCompareView } from '../CompetitorCompareView';

const competitor = (id: string, name: string) => ({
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
  city: null,
  countryCode: null,
  website: null,
  notes: null,
  lastVerifiedAt: null,
  importBatchId: null,
  isDeleted: false,
  createdAt: null,
  updatedAt: null,
});

afterEach(() => {
  cleanup();
  listCompetitors.mockReset();
  compareCompetitors.mockReset();
});

describe('competitor comparison', () => {
  it('lists the competitors it will compare and says no comparison has run yet', async () => {
    listCompetitors.mockResolvedValue([competitor('cmp-1', 'وكالة النيل'), competitor('cmp-2', 'D-Eclare')]);
    compareCompetitors.mockResolvedValue([
      {
        id: 'cmp-1',
        name: 'وكالة النيل',
        competitorType: 'agency',
        classification: 'direct',
        status: 'active',
        services: ['موقع بحجز'],
        capabilities: { bookingEngine: { state: 'yes', note: null, label: 'محرك حجز مباشر' } },
        markets: [],
        pricing: [
          {
            serviceId: null,
            pricingModel: 'دفعة واحدة',
            amountMin: 1000,
            amountMax: 2000,
            currency: 'EGP',
            billingPeriod: null,
            rawText: null,
            observedAt: null,
            verificationStatus: 'unverified',
          },
        ],
        digitalPresence: null,
        reviews: null,
        missing: ['digital'],
      },
      {
        id: 'cmp-2',
        name: 'D-Eclare',
        competitorType: 'agency',
        classification: 'direct',
        status: 'active',
        services: [],
        capabilities: {},
        markets: [],
        pricing: [],
        digitalPresence: null,
        reviews: null,
        missing: [],
      },
    ]);

    render(
      <I18nProvider>
        <ToastProvider>
          <CompetitorCompareView refreshTick={0} />
        </ToastProvider>
      </I18nProvider>,
    );

    await waitFor(() => expect(listCompetitors).toHaveBeenCalledWith('ws-1', {}));
    await waitFor(() => expect(screen.getByText('D-Eclare')).toBeTruthy());
    expect(screen.getByText('لم تُجرَ مقارنة بعد')).toBeTruthy();

    // The picker is a native checkbox with a real label, so the test activates it the way a
    // person does: by the label text. This drives the real selection state, not a DOM attribute.
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    fireEvent.click(screen.getByLabelText('وكالة النيل'));
    fireEvent.click(screen.getByLabelText('D-Eclare'));
    await waitFor(() => expect(screen.getByText('المحدد: 2 / 4')).toBeTruthy());

    const compareButton = screen.getByRole('button', { name: 'قارن' }) as HTMLButtonElement;
    expect(compareButton.disabled).toBe(false);
    fireEvent.click(compareButton);

    await waitFor(() =>
      expect(compareCompetitors).toHaveBeenCalledWith('ws-1', ['cmp-1', 'cmp-2']),
    );
    await waitFor(() => expect(screen.getByText('محرك حجز مباشر')).toBeTruthy());
    expect(screen.getByText(/1000/)).toBeTruthy();
  });
});
