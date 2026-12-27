import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchProspectCoverage, setScope, scope } = vi.hoisted(() => ({
  fetchProspectCoverage: vi.fn(),
  setScope: vi.fn(),
  scope: { market: 'hotels', place: 'eg:north' },
}));

vi.mock('./prospectService', () => ({ fetchProspectCoverage }));
vi.mock('@aqar/ui/shell/scope', () => ({ useScope: () => scope, setScope }));
vi.mock('@aqar/i18n', async (original) => {
  const t = (key: string) => key;
  return { ...(await original<typeof import('@aqar/i18n')>()), useI18n: () => ({ t, locale: 'en' }) };
});

import { CoverageCard } from './CoverageCard';

const part = (place: string | null, nameEn: string, total: number, contacted: number, ready: number) => ({
  place,
  direction: null,
  nameAr: nameEn,
  nameEn,
  total,
  contacted,
  need: total / 2,
  ready,
  competitors: place ? 7 : null,
  score: ready,
});

afterEach(cleanup);

describe('CoverageCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    fetchProspectCoverage.mockResolvedValue({
      total: 100,
      contacted: 10,
      parts: [part('giza', 'Giza', 60, 5, 40), part(null, 'Typed town', 40, 5, 3)],
    });
  });

  it('says how many days are left, and changes them with the pace', async () => {
    render(<CoverageCard revision={0} />);
    const pace = await screen.findByLabelText(/coverage\.pace/);
    // 40 left at 20 a day.
    expect(screen.getByText('prospects.coverage.daysToHalf').closest('.crm-stat')?.textContent).toContain('2');
    fireEvent.change(pace, { target: { value: '8' } });
    expect(screen.getByText('prospects.coverage.daysToHalf').closest('.crm-stat')?.textContent).toContain('5');
    expect(localStorage.getItem('aqar.prospects.pace')).toBe('8');
  });

  it('opens a part in the header and keeps the market, and offers nothing to open for a typed place', async () => {
    render(<CoverageCard revision={0} />);
    fireEvent.click(await screen.findByRole('button', { name: 'prospects.coverage.open Giza' }));
    expect(setScope).toHaveBeenCalledWith({ market: 'hotels', place: 'giza' });
    expect(screen.queryByRole('button', { name: /Typed town/ })).toBeNull();
    expect(screen.getAllByText('prospects.coverage.start')).toHaveLength(1);
  });

  it('shows why a part is promising', async () => {
    render(<CoverageCard revision={0} />);
    const row = (await screen.findByRole('button', { name: /Giza/ })).closest('tr');
    expect([...(row?.cells ?? [])].slice(1).map((cell) => cell.textContent)).toEqual(['40', '8% (5/60)', '40', '50%', '7', '2']);
  });

  it('reads again after a prospect moves', async () => {
    const view = render(<CoverageCard revision={0} />);
    await waitFor(() => expect(fetchProspectCoverage).toHaveBeenCalledTimes(1));
    view.rerender(<CoverageCard revision={1} />);
    await waitFor(() => expect(fetchProspectCoverage).toHaveBeenCalledTimes(2));
  });
});
