// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ContractRecurringForm, RecurringRevenuePanel } from './ContractRecurring';
import type { ProposalClient } from './proposalService';

afterEach(cleanup);
vi.mock('@aqar/ui/primitives', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@aqar/ui/primitives')>();
  return { ...actual, DatePicker: ({ value, onChange, 'aria-label': label }: { value: string; onChange: (v: string) => void; 'aria-label'?: string }) =>
    <input aria-label={label} value={value} onChange={e => onChange(e.target.value)} /> };
});
it('records agreed terms and displays the scheduled monthly equivalent', async () => {
  const saveRecurring = vi.fn().mockResolvedValue({ version: 1 });
  const onSaved = vi.fn();
  const client = { saveRecurring, recurringRevenue: vi.fn().mockResolvedValue([{ proposalId: 'p', clientName: 'Client', monthlyPiasters: 12000 }]) } as unknown as ProposalClient;
  render(<ContractRecurringForm proposalId="p" version={1} terms={null} client={client} ar={false} onSaved={onSaved} />);
  fireEvent.change(screen.getByLabelText('Amount per period in EGP'), { target: { value: '120' } });
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2027-01-01' } });
  fireEvent.change(screen.getByLabelText('Service description'), { target: { value: 'Support' } });
  fireEvent.change(screen.getByLabelText('Client acceptance reference'), { target: { value: 'signed' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save recurring terms' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(saveRecurring).toHaveBeenCalledWith({ proposalId: 'p', version: 1, cadence: 'monthly', amount: '120',
    startsOn: '2027-01-01', endsOn: null, description: 'Support', reference: 'signed' });
  render(<RecurringRevenuePanel client={client} ar={false} />);
  fireEvent.click(screen.getByRole('button', { name: 'Scheduled recurring revenue' }));
  expect(await screen.findByRole('link', { name: 'Client' })).toBeTruthy();
});
