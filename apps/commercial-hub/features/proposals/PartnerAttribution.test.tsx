// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@aqar/i18n';
import { PartnerAttribution } from './PartnerAttribution';
import type { ProposalClient } from './proposalService';

afterEach(cleanup);

it('creates a partner agreement and selects it for the proposal', async () => {
  const onChange = vi.fn();
  const savePartner = vi.fn(async () => ({ id: 'p1', name: 'Partner', commissionBps: 750, isActive: true }));
  const client = { partners: async () => [], savePartner } as unknown as ProposalClient;
  render(<I18nProvider initialLocale="en"><PartnerAttribution client={client} value="" onChange={onChange} ar={false} /></I18nProvider>);
  fireEvent.change(screen.getByLabelText('New partner name'), { target: { value: 'Partner' } });
  fireEvent.change(screen.getByLabelText('Commission rate %'), { target: { value: '7.5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add partner' }));
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('p1'));
  expect(savePartner).toHaveBeenCalledWith({ name: 'Partner', commissionBps: 750, isActive: true });
});
