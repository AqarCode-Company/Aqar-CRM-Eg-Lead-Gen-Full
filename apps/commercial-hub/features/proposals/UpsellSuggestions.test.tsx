// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { UpsellSuggestions } from './UpsellSuggestions';
import type { ProposalClient } from './proposalService';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('opens a review for the linked company without saving a proposal', async () => {
  const client = { upsellContext: vi.fn().mockResolvedValue({ companyId: 'c', includedAddonIds: [], coverage: {
    requirements: ['Pay'], links: [{ requirement: 'Pay', systemId: 's' }], systems: [{ id: 's', stance: 'build',
      service: { kind: 'addon', id: 'pay', priceEgp: 20 } }],
  } }) } as unknown as ProposalClient;
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ plans: [],
    addons: [{ id: 'pay', nameEn: 'Payments', nameAr: 'دفع', priceEgp: 20 }] }) }));
  const onStart = vi.fn();
  render(<UpsellSuggestions proposalId="p" client={client} ar={false} onStart={onStart} />);
  fireEvent.click(screen.getByRole('button', { name: 'Suggest additional services' }));
  expect(await screen.findByText('Payments')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Review in a new proposal' }));
  expect(onStart).toHaveBeenCalledWith('c', 'pay');
  expect(client.upsellContext).toHaveBeenCalledWith('p');
});
