// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@aqar/i18n', () => ({ useI18n: () => ({ locale: 'en', t: (key: string) => key }) }));

import { ProposalsView } from './ProposalsView';
import type { Proposal, ProposalClient } from './proposalService';

const proposal: Proposal = {
  id: 'p-1', reference: 'CP-20261224-8F14E4', clientName: 'شركة النور', companyId: null,
  tierId: 'start', addonIds: [], extraPages: 0, currency: 'EGP', language: 'ar',
  discountKind: 'none', discountValue: null, discountReason: null, discountActor: null,
  subtotal: 12900, discountTotal: 0, total: 12900, monthlyTotal: null, yearlyTotal: null,
  validityDays: 14, quote: { currency: 'EGP', lines: [], subtotal: 12900, discount: null, total: 12900, validityDays: 14, notes: [] },
  vat: { ratePercent: 14, lineApplies: false, registrationNumber: null },
  status: 'issued', version: 1, supersedesId: null, decisionReason: null,
  issuedAt: '2026-12-24T08:00:00.000Z', decidedAt: null,
  createdAt: '2026-12-24T07:00:00.000Z', updatedAt: '2026-12-24T08:00:00.000Z',
};

function client(overrides: Partial<ProposalClient> = {}): ProposalClient {
  return {
    list: async () => ({ proposals: [proposal], hasMore: false, nextCursor: null }),
    get: async () => proposal,
    save: async () => proposal,
    issue: async () => proposal,
    decide: async () => proposal,
    revise: async () => proposal,
    ...overrides,
  };
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      version: 1,
      plans: [{ id: 'start', nameEn: 'Starter site', nameAr: 'موقع بداية', priceEgp: 12900, deliveryDays: 14, includesEn: ['x'], includesAr: ['س'] }],
      addons: [],
    }),
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the proposals screen', () => {
  it('lists what the workspace saved, with its number and total', async () => {
    render(<ProposalsView client={client()} />);
    await waitFor(() => expect(screen.getByText('شركة النور')).toBeTruthy());
    expect(screen.getByText(/CP-20261224-8F14E4/)).toBeTruthy();
    // The total now renders in more than one place (the row's figure and the summary), which is why
    // this asks for at least one rather than exactly one.
    expect(screen.getAllByText(/12,900|12900/).length).toBeGreaterThan(0);
  });

  it('offers the decision actions an issued proposal allows, and calls the API with that id', async () => {
    const decide = vi.fn(async () => ({ ...proposal, status: 'accepted' as const }));
    render(<ProposalsView client={client({ decide })} />);
    await waitFor(() => expect(screen.getByText('Accept')).toBeTruthy());
    screen.getByText('Accept').click();
    await waitFor(() => expect(decide).toHaveBeenCalledWith('p-1', 'accepted'));
  });

  it('says so when the proposals cannot be read', async () => {
    render(<ProposalsView client={client({ list: async () => { throw new Error('offline'); } })} />);
    await waitFor(() => expect(screen.getByText('Proposals could not be read.')).toBeTruthy());
  });
});
