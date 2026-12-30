// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { PartnerSettlements } from './PartnerSettlements';
import type { ProposalClient } from './proposalService';

afterEach(cleanup);
it('approves a reserved request and refreshes the payment controls', async () => {
  const settlement = { id: 's1', partnerId: 'p1', partnerName: 'Partner', requestReference: 'request-1',
    amountPiasters: 7000, status: 'pending', requestedAt: '2026-01-01', reviewedAt: null, paymentReference: null, paidAt: null };
  const balances = [{ partnerId: 'p1', name: 'Partner', earnedPiasters: 10000, reservedPiasters: 7000, paidPiasters: 0, availablePiasters: 3000 }];
  const settlements = vi.fn().mockResolvedValueOnce({ balances, settlements: [settlement] })
    .mockResolvedValueOnce({ balances, settlements: [{ ...settlement, status: 'approved' }] });
  const writeSettlement = vi.fn(async () => undefined);
  const client = { settlements, writeSettlement } as unknown as ProposalClient;
  render(<I18nProvider initialLocale="en"><PartnerSettlements client={client} ar={false} /></I18nProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Partner settlements' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
  expect(await screen.findByLabelText('Confirmed payment reference')).toBeTruthy();
  expect(writeSettlement).toHaveBeenCalledWith({ operation: 'approve', partnerId: 'p1', id: 's1' });
});
