import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';
import type { MarketInsights } from './types';

const getMarketInsights = vi.fn();
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.com' } }),
}));
vi.mock('./competitorService', () => ({
  getMarketInsights: (...args: unknown[]) => getMarketInsights(...args),
}));

const { MarketIntelligenceView } = await import('./MarketIntelligenceView');

const insights = (openNeeds: number): MarketInsights => ({
  needs: [],
  pains: [],
  findings: [],
  coverage: { openNeeds, pains: 0, openFindings: 0, convertedFindings: 0 },
});

function renderView() {
  return render(
    <I18nProvider>
      <ToastProvider>
        <MarketIntelligenceView refreshTick={0} />
      </ToastProvider>
    </I18nProvider>,
  );
}

describe('migrated market intelligence', () => {
  beforeEach(() => {
    getMarketInsights.mockReset();
  });

  afterEach(cleanup);

  it('renders the coverage totals from the server', async () => {
    getMarketInsights.mockResolvedValue(insights(3));
    renderView();
    expect(await screen.findByText('استخبارات السوق')).toBeTruthy();
    expect(await screen.findByText('احتياجات مفتوحة')).toBeTruthy();
  });

  it('shows the empty state when no needs are recorded', async () => {
    getMarketInsights.mockResolvedValue(insights(0));
    renderView();
    expect(await screen.findByText('لا احتياجات مسجلة')).toBeTruthy();
  });
});
