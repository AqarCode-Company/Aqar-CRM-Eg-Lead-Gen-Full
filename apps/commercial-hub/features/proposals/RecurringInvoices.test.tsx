// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RecurringInvoicesPanel } from './RecurringInvoices';
import type { ProposalClient } from './proposalService';

afterEach(cleanup);
it('issues the next period and records a confirmed collection on its invoice', async () => {
  const invoice = { id: 'i', version: 1, periodIndex: 0, periodStart: '2020-01-01', periodEnd: '2020-02-01',
    amountPiasters: 10000, netPiasters: 0, clientName: 'Client', description: 'Support', entries: [] };
  const write = vi.fn().mockResolvedValue([invoice]);
  const onChange = vi.fn();
  const client = { recurringInvoice: write } as unknown as ProposalClient;
  render(<RecurringInvoicesPanel proposalId="p" terms={{ version: 1, cadence: 'monthly', amountPiasters: 10000,
    startsOn: '2020-01-01', endsOn: null, description: 'Support', reference: 'signed' }} invoices={[invoice]} client={client} ar={false} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: 'Issue next due period' }));
  await waitFor(() => expect(write).toHaveBeenCalledWith({ proposalId: 'p', operation: 'issue', version: 1, periodIndex: 1 }));
  fireEvent.change(screen.getByLabelText('Amount in EGP'), { target: { value: '25' } });
  fireEvent.change(screen.getByLabelText('Confirmed transaction reference'), { target: { value: 'bank-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Record collection' }));
  await waitFor(() => expect(write).toHaveBeenLastCalledWith({ proposalId: 'p', operation: 'entry', invoiceId: 'i', kind: 'collection', amount: '25', reference: 'bank-1' }));
});
