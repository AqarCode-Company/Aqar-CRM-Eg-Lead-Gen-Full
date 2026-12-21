import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import type { Competitor } from './types';

const listCompetitors = vi.fn();
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.com' } }),
}));
vi.mock('./competitorService', () => ({
  listCompetitors: (...args: unknown[]) => listCompetitors(...args),
}));

const { CompetitorCompareView } = await import('./CompetitorCompareView');

const competitor = (id: string, name: string): Competitor => ({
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

function renderView() {
  return render(
    <I18nProvider>
      <CompetitorCompareView refreshTick={0} />
    </I18nProvider>,
  );
}

describe('migrated competitor compare', () => {
  beforeEach(() => {
    listCompetitors.mockReset();
  });

  afterEach(cleanup);

  it('lists competitors to compare and the empty comparison state', async () => {
    listCompetitors.mockResolvedValue([competitor('c-1', 'شركة ألف'), competitor('c-2', 'شركة باء')]);
    renderView();
    expect(await screen.findByText('مقارنة المنافسين')).toBeTruthy();
    expect(await screen.findByText('شركة ألف')).toBeTruthy();
    expect(await screen.findByText('لم تُجرَ مقارنة بعد')).toBeTruthy();
  });

  it('renders with no competitors on record', async () => {
    listCompetitors.mockResolvedValue([]);
    renderView();
    expect(await screen.findByText('مقارنة المنافسين')).toBeTruthy();
  });
});
