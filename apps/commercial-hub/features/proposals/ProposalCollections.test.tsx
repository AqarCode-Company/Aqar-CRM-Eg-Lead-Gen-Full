// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@aqar/i18n';
import { ProposalCollections } from './ProposalCollections';
import type { Proposal, ProposalClient } from './proposalService';

afterEach(cleanup);

it('records a collection against the selected installment', async () => {
  const proposal = { id: 'p1', status: 'accepted', currency: 'EGP' } as Proposal;
  const installments = [1, 2].map((position) => ({ position, dueDate: `2026-0${position}-01`, amountPiasters: 50000,
    allocatedPiasters: 0, outstandingPiasters: 50000 }));
  const recordCollection = vi.fn().mockResolvedValue({});
  const client = { get: vi.fn().mockResolvedValue({ ...proposal, installments }), recordCollection } as unknown as ProposalClient;
  render(<I18nProvider initialLocale="en"><ProposalCollections proposal={proposal} client={client} ar={false} /></I18nProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Collection ledger' }));
  await screen.findByRole('heading', { name: 'Installment schedule' });
  fireEvent.click(screen.getByRole('combobox', { name: 'Installment allocation' }));
  fireEvent.click(await screen.findByRole('option', { name: /Term 2/ }));
  fireEvent.change(screen.getByLabelText('Amount in EGP'), { target: { value: '100' } });
  fireEvent.change(screen.getByLabelText('Transaction reference'), { target: { value: 'target-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Record confirmed entry' }));
  await waitFor(() => expect(recordCollection).toHaveBeenCalledWith({ proposalId: 'p1', kind: 'collection',
    amount: '100', reference: 'target-1', installmentPosition: 2 }));
});

it('shows the contribution returned by the project report', async () => {
  const proposal = { id: 'p1', status: 'accepted', currency: 'EGP' } as Proposal;
  const client = { recordCollection: vi.fn(), get: vi.fn().mockResolvedValue({ ...proposal, profitability: {
    projectId: 'd1', proposalId: 'p1', costPiasters: 12550, contributionPiasters: 37450,
  } }) } as unknown as ProposalClient;
  render(<I18nProvider initialLocale="en"><ProposalCollections proposal={proposal} client={client} ar={false} /></I18nProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Collection ledger' }));
  expect(await screen.findByText(/Cash contribution after costs and commission.*374.50/)).toBeTruthy();
});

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

it('issues an internal invoice and links to its stored print copy', async () => {
  const proposal = { id: 'p1', status: 'accepted', currency: 'EGP' } as Proposal;
  const invoice = { id: 'd1', kind: 'invoice', number: 'INV-1' };
  const get = vi.fn().mockResolvedValueOnce({ ...proposal, documents: [] })
    .mockResolvedValueOnce({ ...proposal, documents: [invoice] });
  const issueDocument = vi.fn(async () => invoice);
  const client = { get, issueDocument, recordCollection: vi.fn() } as unknown as ProposalClient;
  render(<I18nProvider initialLocale="en"><ProposalCollections proposal={proposal} client={client} ar={false} /></I18nProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Collection ledger' }));
  const button = await screen.findByRole('button', { name: 'Issue internal invoice' });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button);
  const link = await screen.findByRole('link', { name: /Internal invoice.*INV-1/ });
  expect(link.getAttribute('href')).toBe('/proposals/p1/documents/d1/print');
  expect(issueDocument).toHaveBeenCalledWith({ proposalId: 'p1' });
});
