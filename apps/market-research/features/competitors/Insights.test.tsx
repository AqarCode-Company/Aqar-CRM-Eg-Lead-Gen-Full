import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import type { CompetitorOverview, MarketInsights } from './types';

const getCompetitorOverview = vi.fn();
const getMarketInsights = vi.fn();
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.com' } }),
}));
vi.mock('./competitorService', () => ({
  getCompetitorOverview: (...args: unknown[]) => getCompetitorOverview(...args),
  getMarketInsights: (...args: unknown[]) => getMarketInsights(...args),
}));

const { CompetitorInsightsView } = await import('./CompetitorInsightsView');

const overview: CompetitorOverview = {
  totals: {
    competitors: 0,
    byStatus: {},
    byType: {},
    byClassification: {},
  },
  freshness: { neverVerified: 0, verifiedLast30Days: 0, staleOver90Days: 0 },
  records: { services: 0, pricingObservations: 0, evidenceSources: 0, companyLinks: 0 },
  findings: { byStatus: {} },
  openNeeds: { bySeverity: {} },
  recentlyUpdated: [],
};

const insights: MarketInsights = {
  needs: [],
  pains: [],
  findings: [],
  coverage: { openNeeds: 0, pains: 0, openFindings: 0, convertedFindings: 0 },
};

function renderView() {
  return render(
    <I18nProvider>
      <CompetitorInsightsView refreshTick={0} />
    </I18nProvider>,
  );
}

describe('migrated competitor insights', () => {
  beforeEach(() => {
    getCompetitorOverview.mockReset();
    getMarketInsights.mockReset();
  });

  afterEach(cleanup);

  it('renders the insights empty state from both server reads', async () => {
    getCompetitorOverview.mockResolvedValue(overview);
    getMarketInsights.mockResolvedValue(insights);
    renderView();
    expect(await screen.findByText('لا تحليلات بعد')).toBeTruthy();
  });

  it('shows the error state when a read fails', async () => {
    getCompetitorOverview.mockRejectedValue(new Error('boom'));
    getMarketInsights.mockResolvedValue(insights);
    renderView();
    expect(await screen.findByText(/boom|خطأ|تعذر/)).toBeTruthy();
  });
});
