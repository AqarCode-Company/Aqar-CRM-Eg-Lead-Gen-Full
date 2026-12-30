// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@aqar/i18n';
import { ProposalContract } from './ProposalContract';
import type { Proposal, ProposalClient } from './proposalService';

afterEach(cleanup);

it('records the agreed contract with its acceptance reference', async () => {
  const proposal = { id: 'p1', status: 'accepted', currency: 'EGP' } as Proposal;
  const writeContract = vi.fn(async () => ({ id: 'c1', currentVersion: 1, changes: [], versions: [{
    version: 1, scope: 'Website', terms: 'One month', amountPiasters: 10000, acceptanceReference: 'signed-1',
  }] }));
  const client = { get: async () => ({ ...proposal, contract: null }), writeContract } as unknown as ProposalClient;
  render(<I18nProvider initialLocale="en"><ProposalContract proposal={proposal} client={client} ar={false} /></I18nProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Contract and scope changes' }));
  await screen.findByLabelText('Agreed scope');
  fireEvent.change(screen.getByLabelText('Agreed scope'), { target: { value: 'Website' } });
  fireEvent.change(screen.getByLabelText('Terms'), { target: { value: 'One month' } });
  fireEvent.change(screen.getByLabelText('Client acceptance reference'), { target: { value: 'signed-1' } });
  await waitFor(() => expect((screen.getByRole('button', { name: 'Record agreed contract' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: 'Record agreed contract' }));
  expect(await screen.findByText('Contract version 1')).toBeTruthy();
  expect(writeContract).toHaveBeenCalledWith({ proposalId: 'p1', operation: 'create', scope: 'Website', terms: 'One month', reference: 'signed-1' });
});
