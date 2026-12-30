import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MarketPerformancePanel } from './MarketPerformancePanel';

const state = vi.hoisted(() => ({ call: vi.fn(), scope: { market: '', place: '' } }));
vi.mock('@aqar/api-client', () => ({ callApi: state.call }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: 'test' } }) }));
vi.mock('@aqar/i18n', () => ({ useI18n: () => ({ locale: 'en', t: (key: string) => key }) }));
vi.mock('@aqar/shared-utils', () => ({ formatAppError: () => 'Request failed' }));
vi.mock('@aqar/ui/shell/scope', () => ({ useScope: () => state.scope }));
vi.mock('@aqar/ui/controls', () => ({ Table: ({ children }: { children: ReactNode }) => <table>{children}</table> }));
vi.mock('@aqar/ui/workspace', () => ({ SectionCard: ({ children }: { children: ReactNode }) => <section>{children}</section> }));
vi.mock('@aqar/ui/primitives', () => ({
  LoadingState: () => <p>Loading</p>,
  EmptyState: ({ description }: { description: string }) => <p>{description}</p>,
  ErrorState: ({ message, onRetry }: { message: string; onRetry: () => void }) => <button onClick={onRetry}>{message}</button>,
}));

beforeEach(() => { state.call.mockReset(); state.scope = { market: '', place: '' }; });
afterEach(cleanup);

describe('MarketPerformancePanel', () => {
  it('renders attributed figures and reloads when the shared scope changes', async () => {
    state.call.mockResolvedValueOnce({ sectors: [{ sectorId: 'hotels', nameEn: 'Hotels', nameAr: 'فنادق',
      opportunities: 3, won: 1, lost: 1, winRate: 0.5, projects: 2, attributedProjects: 1,
      collectedPiasters: 50000, contributionPiasters: 37450, contractedProjects: 1, contractValuePiasters: 120000,
      recurringTermProjects: 1, monthlyRecurringPiasters: 2000 }] }).mockResolvedValueOnce({ sectors: [] });
    const view = render(<MarketPerformancePanel />);
    expect(await screen.findByText('Hotels')).toBeTruthy();
    expect(screen.getByText('50%')).toBeTruthy();
    state.scope = { market: 'hotels', place: 'eg' };
    view.rerender(<MarketPerformancePanel />);
    await waitFor(() => expect(state.call).toHaveBeenLastCalledWith('market-performance', { market: 'hotels', place: 'eg' }, expect.any(AbortSignal)));
    expect(await screen.findByText('reports.marketEmpty')).toBeTruthy();
  });

  it('offers retry after a failed request', async () => {
    state.call.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ sectors: [] });
    render(<MarketPerformancePanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Request failed' }));
    expect(await screen.findByText('reports.marketEmpty')).toBeTruthy();
  });
});
