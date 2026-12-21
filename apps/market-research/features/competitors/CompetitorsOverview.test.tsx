import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import type { CompetitorOverview } from './types';

const getCompetitorOverview = vi.fn();
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.com' } }),
}));
vi.mock('./competitorService', () => ({
  getCompetitorOverview: (...args: unknown[]) => getCompetitorOverview(...args),
}));

const { CompetitorsOverviewView } = await import('./CompetitorsOverviewView');

const overview = (competitors: number): CompetitorOverview => ({
  totals: {
    competitors,
    byStatus: { active: Math.max(competitors, 1), watch: 0, archived: 0 },
    byType: { agency: competitors, saas_local: 0, saas_foreign: 0, freelancer: 0, reseller: 0 },
    byClassification: {},
  },
  freshness: { neverVerified: competitors, verifiedLast30Days: 0, staleOver90Days: 0 },
  records: { services: 0, pricingObservations: 0, evidenceSources: 0, companyLinks: 0 },
  findings: { byStatus: {} },
  openNeeds: { bySeverity: {} },
  recentlyUpdated: [],
});

function renderView() {
  return render(
    <I18nProvider>
      <CompetitorsOverviewView refreshTick={0} onOpenCompetitor={() => {}} />
    </I18nProvider>,
  );
}

describe('migrated competitor overview', () => {
  beforeEach(() => {
    getCompetitorOverview.mockReset();
  });

  afterEach(cleanup);

  it('lists the landing totals from the server', async () => {
    getCompetitorOverview.mockResolvedValue(overview(2));
    renderView();
    expect(await screen.findByText('المنافسون')).toBeTruthy();
  });

  it('shows the empty state when there are no competitors', async () => {
    getCompetitorOverview.mockResolvedValue(overview(0));
    renderView();
    expect(await screen.findByText('لا توجد بيانات بعد')).toBeTruthy();
  });
});
