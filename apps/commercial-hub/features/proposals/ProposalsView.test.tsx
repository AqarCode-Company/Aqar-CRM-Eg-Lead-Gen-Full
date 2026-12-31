// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@aqar/i18n', () => {
  const useI18n = () => ({ locale: 'en', t: (key: string) => key });
  return { useI18n, useOptionalI18n: useI18n };
});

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
    createLink: async () => ({ token: 'T'.repeat(43), link: { expiresAt: '2027-01-07T22:00:00.000Z', firstOpenedAt: null } }),
    revokeLink: async () => undefined,
    templates: async () => [],
    saveTemplate: async () => undefined,
    deleteTemplate: async () => undefined,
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

  it('makes the client link, shows its address once, and revokes it', async () => {
    const revokeLink = vi.fn(async () => undefined);
    render(<ProposalsView client={client({ revokeLink })} />);
    (await screen.findByRole('button', { name: 'Client link' })).click();
    const address = await screen.findByLabelText<HTMLInputElement>('Client link address');
    // After `#`, so the secret is never part of a request.
    expect(address.value).toBe(`${window.location.origin}/offer#${'T'.repeat(43)}`);
    screen.getByRole('button', { name: 'Revoke the link' }).click();
    await waitFor(() => expect(screen.queryByLabelText('Client link address')).toBeNull());
    expect(revokeLink).toHaveBeenCalledWith('p-1');
  });

  it('names the client who decided through the link', async () => {
    const decided = { ...proposal, status: 'accepted' as const, decidedByClientName: 'Mona' };
    render(<ProposalsView client={client({ list: async () => ({ proposals: [decided], hasMore: false, nextCursor: null }) })} />);
    expect(await screen.findByText(/Client: Mona/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Client link' })).toBeNull();
  });

  it('fills the form from a template, leaves out what is no longer sold, and saves the choices without a price', async () => {
    const saveTemplate = vi.fn(async () => undefined);
    render(<ProposalsView client={client({
      saveTemplate,
      templates: async () => [{ id: 't-1', name: 'Small hotel', tierId: 'start', addonIds: ['gone'], extraPages: 3, language: 'ar' }],
    })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'New proposal' }));
    await screen.findAllByText(/12,900|12900/);
    fireEvent.click(await screen.findByRole('button', { name: 'Use: Small hotel' }));
    expect(await screen.findByText(/no longer on the price list/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Template name'), { target: { value: 'Mine' } });
    fireEvent.click(screen.getByRole('button', { name: /Save the new proposal/ }));
    await waitFor(() => expect(saveTemplate).toHaveBeenCalledWith({ name: 'Mine', tierId: 'start', addonIds: [], extraPages: 3, language: 'en' }));
  });

  it('says so when the proposals cannot be read', async () => {
    render(<ProposalsView client={client({ list: async () => { throw new Error('offline'); } })} />);
    await waitFor(() => expect(screen.getByText('Proposals could not be read.')).toBeTruthy());
  });
});

it('searches the server for proposals outside the first page', async () => {
  const older = { ...proposal, id: 'older', clientName: 'Older Hotel', reference: 'CP-OLD' };
  const list = vi.fn(async (input?: { search?: string }) => ({
    proposals: input?.search === 'Older Hotel' ? [older] : [proposal],
    hasMore: false, nextCursor: null,
  }));
  render(<ProposalsView client={client({ list })} />);
  await screen.findByText('شركة النور');
  fireEvent.change(screen.getByPlaceholderText('Search by client or number'), { target: { value: 'Older Hotel' } });
  await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ search: 'Older Hotel' })));
  expect(await screen.findByText('Older Hotel')).toBeTruthy();
});

it('loads older server pages with the returned cursor', async () => {
  const older = { ...proposal, id: 'older', clientName: 'Older Hotel', reference: 'CP-OLD' };
  const cursor = { updatedAt: '2026-12-24T07:00:00.000Z', id: proposal.id };
  const list = vi.fn(async (input?: { cursor?: typeof cursor }) => input?.cursor
    ? { proposals: [older], hasMore: false, nextCursor: null }
    : { proposals: [proposal], hasMore: true, nextCursor: cursor });
  render(<ProposalsView client={client({ list })} />);
  await screen.findByText('شركة النور');
  fireEvent.click(screen.getByRole('button', { name: 'Load older proposals' }));
  expect(await screen.findByText('Older Hotel')).toBeTruthy();
  expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor, limit: 100 }));
  expect(screen.queryByRole('button', { name: 'Load older proposals' })).toBeNull();
});

it('ignores a stale search response that lands after a newer query', async () => {
  const older = { ...proposal, id: 'older', clientName: 'Older Hotel', reference: 'CP-OLD' };
  const newer = { ...proposal, id: 'newer', clientName: 'Newer Hotel', reference: 'CP-NEW' };
  let releaseFirst = () => {};
  const list = vi.fn((input?: { search?: string }) => {
    if (input?.search === 'Older') {
      return new Promise<{ proposals: Proposal[]; hasMore: boolean; nextCursor: null }>((resolve) => {
        releaseFirst = () => resolve({ proposals: [older], hasMore: false, nextCursor: null });
      });
    }
    if (input?.search === 'Newer') {
      return Promise.resolve({ proposals: [newer], hasMore: false, nextCursor: null });
    }
    return Promise.resolve({ proposals: [proposal], hasMore: false, nextCursor: null });
  });
  render(<ProposalsView client={client({ list })} />);
  await screen.findByText('شركة النور');
  const box = screen.getByPlaceholderText('Search by client or number');
  fireEvent.change(box, { target: { value: 'Older' } });
  await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ search: 'Older' })));
  fireEvent.change(box, { target: { value: 'Newer' } });
  await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ search: 'Newer' })));
  expect(await screen.findByText('Newer Hotel')).toBeTruthy();
  releaseFirst();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByText('Older Hotel')).toBeNull();
  expect(screen.getByText('Newer Hotel')).toBeTruthy();
});

it('keeps the status filter when loading older pages', async () => {
  const accepted = { ...proposal, status: 'accepted' as const };
  const olderAccepted = { ...proposal, id: 'older', clientName: 'Older Hotel', reference: 'CP-OLD', status: 'accepted' as const };
  const cursor = { updatedAt: '2026-12-24T07:00:00.000Z', id: proposal.id };
  const list = vi.fn(async (input?: { cursor?: typeof cursor }) => input?.cursor
    ? { proposals: [olderAccepted], hasMore: false, nextCursor: null }
    : { proposals: [accepted], hasMore: true, nextCursor: cursor });
  render(<ProposalsView client={client({ list })} />);
  await screen.findByText('شركة النور');
  fireEvent.click(screen.getByRole('button', { name: 'Status' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Accepted' }));
  await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ status: 'accepted' })));
  fireEvent.click(screen.getByRole('button', { name: 'Load older proposals' }));
  expect(await screen.findByText('Older Hotel')).toBeTruthy();
  expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ cursor, status: 'accepted' }));
});
