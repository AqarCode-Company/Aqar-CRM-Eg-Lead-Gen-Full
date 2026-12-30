// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@aqar/i18n';
import { ContractRenewalForm, RenewalRecommendations } from './ContractRenewals';
import type { ProposalClient } from './proposalService';

afterEach(cleanup);
vi.mock('@aqar/ui/primitives', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@aqar/ui/primitives')>();
  return { ...actual, DatePicker: ({ value, onChange }: { value: string; onChange: (value: string) => void }) =>
    <input aria-label="Renewal date" value={value} onChange={(event) => onChange(event.target.value)} /> };
});

it('saves a date for the displayed contract version', async () => {
  const saveRenewal = vi.fn().mockResolvedValue({ version: 2, date: '2027-01-01', leadDays: 20 });
  const onSaved = vi.fn();
  const client = { saveRenewal } as unknown as ProposalClient;
  render(<I18nProvider initialLocale="en"><ContractRenewalForm proposalId="p1" version={2} renewal={null} client={client} ar={false} onSaved={onSaved} /></I18nProvider>);
  fireEvent.change(screen.getByLabelText('Renewal date'), { target: { value: '2027-01-01' } });
  fireEvent.change(screen.getByLabelText('Lead time in days'), { target: { value: '20' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save renewal date' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(saveRenewal).toHaveBeenCalledWith({ proposalId: 'p1', version: 2, date: '2027-01-01', leadDays: 20 });
});
it('links overdue recommendations to the owning proposal', async () => {
  const client = { renewals: vi.fn().mockResolvedValue([{ proposalId: 'p1', clientName: 'Client', date: '2026-01-01',
    version: 1, leadDays: 30, daysRemaining: -5 }]) } as unknown as ProposalClient;
  render(<RenewalRecommendations client={client} ar={false} />);
  fireEvent.click(screen.getByRole('button', { name: 'Renewal recommendations' }));
  const link = await screen.findByRole('link', { name: 'Client' });
  expect(link.getAttribute('href')).toBe('/proposals?proposal=p1');
  expect(screen.getByText(/Overdue 5/)).toBeTruthy();
});
