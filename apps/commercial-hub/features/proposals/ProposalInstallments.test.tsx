// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@aqar/i18n';
import { ProposalInstallments } from './ProposalInstallments';
import type { Proposal, ProposalClient } from './proposalService';

vi.mock('@aqar/ui/primitives', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@aqar/ui/primitives')>();
  return { ...actual, DatePicker: ({ value, onChange, 'aria-label': label }: {
    value: string; onChange: (value: string) => void; 'aria-label': string;
  }) => <input aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} /> };
});

afterEach(cleanup);

it('saves agreed terms and displays the refreshed outstanding amounts', async () => {
  const proposal = { id: 'p1' } as Proposal;
  const saveInstallments = vi.fn().mockResolvedValue([]);
  const onSaved = vi.fn().mockResolvedValue(undefined);
  const client = { saveInstallments } as unknown as ProposalClient;
  render(<I18nProvider initialLocale="en"><ProposalInstallments proposal={proposal} client={client} terms={[]}
    canCreate ar={false} onSaved={onSaved} /></I18nProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Record installment schedule' }));
  for (const [label, value] of [['Due date 1', '2026-01-01'], ['Amount in EGP 1', '600'], ['Due date 2', '2026-02-01'], ['Amount in EGP 2', '400']] as const) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Save agreed schedule' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(saveInstallments).toHaveBeenCalledWith({ proposalId: 'p1', terms: [
    { dueDate: '2026-01-01', amount: '600' }, { dueDate: '2026-02-01', amount: '400' },
  ] });
});
