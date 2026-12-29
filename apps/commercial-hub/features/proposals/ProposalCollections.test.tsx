// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@aqar/i18n';
import { ProposalCollections } from './ProposalCollections';
import type { Proposal, ProposalClient } from './proposalService';

afterEach(cleanup);

it('records an externally confirmed collection and refreshes its history', async () => {
  const collection = { collectedPiasters: 10010, refundedPiasters: 0, netPiasters: 10010, commissionPiasters: 751 };
  const proposal = { id: 'p1', status: 'accepted', currency: 'EGP' } as Proposal;
  const get = vi.fn().mockResolvedValueOnce({ ...proposal, collectionEntries: [] }).mockResolvedValueOnce({
    ...proposal, collection, collectionEntries: [{ id: 'e1', kind: 'collection', amountPiasters: 10010, reference: 'bank-1' }],
  });
  const recordCollection = vi.fn(async () => collection);
  const client = { get, recordCollection } as unknown as ProposalClient;
  render(<I18nProvider initialLocale="en"><ProposalCollections proposal={proposal} client={client} ar={false} /></I18nProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Collection ledger' }));
  await screen.findByLabelText('Amount in EGP');
  fireEvent.change(screen.getByLabelText('Amount in EGP'), { target: { value: '100.10' } });
  fireEvent.change(screen.getByLabelText('Transaction reference'), { target: { value: 'bank-1' } });
  await waitFor(() => expect((screen.getByRole('button', { name: 'Record confirmed entry' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: 'Record confirmed entry' }));
  expect(await screen.findByText(/bank-1/)).toBeTruthy();
  expect(recordCollection).toHaveBeenCalledWith({ proposalId: 'p1', kind: 'collection', amount: '100.10', reference: 'bank-1' });
});
