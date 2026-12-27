// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@aqar/i18n', () => {
  const useI18n = () => ({ locale: 'en', t: (key: string) => key });
  return { useI18n, useOptionalI18n: useI18n };
});

import { ClientOfferView } from './ClientOfferView';

const TOKEN = 'T'.repeat(43);
const offer = {
  reference: 'CP-20261224-8F14E4', clientName: 'Nour', language: 'en', timeZone: 'Africa/Cairo',
  issuedAt: '2026-12-24T08:00:00.000Z', validityDays: 14, vat: { ratePercent: 14, lineApplies: false, registrationNumber: null },
  quote: {
    currency: 'EGP', lines: [{ id: 'tier:start', label: 'Starter site', amount: 12900, kind: 'tier' }], subtotal: 12900,
    discount: { kind: 'amount', value: 900, amount: 900, reason: '', actor: '' }, total: 12000, validityDays: 14, notes: [],
  },
  status: 'issued', decidedAt: null, decidedBy: null,
};
const answer = (status: number, body: object) => ({ ok: status < 400, status, json: async () => body });
const calls = vi.fn();

beforeEach(() => {
  calls.mockReset();
  vi.stubGlobal('fetch', calls);
  window.location.hash = TOKEN;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the page a client opens from their link', () => {
  it('shows the document without the notes meant for the workspace, and no credentials are sent', async () => {
    calls.mockResolvedValue(answer(200, { proposal: offer }));
    render(<ClientOfferView />);
    expect(await screen.findByText(/CP-20261224-8F14E4/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/not stored/i);
    expect(document.body.textContent).not.toContain('— —');
    const [url, init] = calls.mock.calls[0] ?? [];
    expect(url).not.toContain(TOKEN);
    expect(Object.keys(init.headers)).toEqual(['Content-Type']);
  });

  it('asks for a name to accept, and for a reason to decline', async () => {
    calls.mockResolvedValueOnce(answer(200, { proposal: offer }));
    render(<ClientOfferView />);
    const accept = await screen.findByRole<HTMLButtonElement>('button', { name: 'Accept the proposal' });
    expect(accept.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Mona' } });
    expect(accept.disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    const refuse = screen.getByRole<HTMLButtonElement>('button', { name: 'Send the refusal' });
    expect(refuse.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Price' } });
    calls.mockResolvedValueOnce(answer(200, { proposal: { ...offer, status: 'declined', decidedAt: '2026-12-25T08:00:00.000Z', decidedBy: 'Mona' } }));
    fireEvent.click(refuse);
    expect(await screen.findByText(/The proposal was declined · By Mona/)).toBeTruthy();
    expect(JSON.parse(calls.mock.calls[1]?.[1].body)).toEqual({ token: TOKEN, decision: 'declined', name: 'Mona', reason: 'Price' });
  });

  it('keeps the form when sending failed, and shows the other answer when someone decided first', async () => {
    calls.mockResolvedValueOnce(answer(200, { proposal: offer }));
    render(<ClientOfferView />);
    fireEvent.change(await screen.findByLabelText('Your name'), { target: { value: 'Mona' } });
    calls.mockRejectedValueOnce(new TypeError('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'Accept the proposal' }));
    expect(await screen.findByText('The decision was not sent. Try again.')).toBeTruthy();
    calls.mockResolvedValueOnce(answer(409, { code: 'already_decided' }));
    calls.mockResolvedValueOnce(answer(200, { proposal: { ...offer, status: 'accepted', decidedAt: '2026-12-25T08:00:00.000Z', decidedBy: 'Sami' } }));
    fireEvent.click(screen.getByRole('button', { name: 'Accept the proposal' }));
    expect(await screen.findByText(/By Sami/)).toBeTruthy();
  });

  it('says a closed link is closed, and offers another try only for a failure', async () => {
    calls.mockResolvedValueOnce(answer(404, { code: 'link_unavailable' }));
    render(<ClientOfferView />);
    expect(await screen.findByText(/This link is not available/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    cleanup();
    calls.mockResolvedValueOnce(answer(500, {}));
    render(<ClientOfferView />);
    calls.mockResolvedValueOnce(answer(200, { proposal: offer }));
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText(/CP-20261224-8F14E4/)).toBeTruthy());
  });
});
