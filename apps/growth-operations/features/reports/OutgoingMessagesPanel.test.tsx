import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', async (original) => ({ ...(await original<object>()), callApi }));

import { OutgoingMessagesPanel } from './OutgoingMessagesPanel';

const monitor = {
  messages: [{
    id: 'm1', channel: 'email', address: 'a@example.com', subject: null, status: 'failed', attempts: 3,
    lastError: 'Mailbox full', createdAt: '2026-12-01T08:00:00Z', claimedAt: null, campaignName: 'Hotels',
  }],
  hasMore: false,
  counts: { queued: 2, claimed: 1, sent: 9, failed: 1, skipped: 0 },
  stalled: 1,
  oldestQueuedAt: '2026-12-01T07:00:00Z',
  pausedDomains: [{ domain: 'soft.example', softBounces: 3, pausedAt: '2026-12-01T07:00:00Z', pauseReason: 'soft_bounces' }],
  suppressedAddresses: 4,
};

beforeEach(() => {
  localStorage.clear();
  callApi.mockReset().mockResolvedValue(monitor);
});
afterEach(cleanup);
const open = (locale: 'ar' | 'en' = 'en') =>
  render(<I18nProvider initialLocale={locale}><OutgoingMessagesPanel timezone="Africa/Cairo" /></I18nProvider>);

describe('the outgoing messages panel', () => {
  it('says why a message failed, what is stuck and which domain is paused', async () => {
    open();
    expect(await screen.findByText('Mailbox full')).toBeTruthy();
    expect(screen.getByText(/no result for over 20 minutes: 1/)).toBeTruthy();
    expect(screen.getByText('soft.example')).toBeTruthy();
    expect(screen.getByText(/Repeated bounces/)).toBeTruthy();
  });

  it('asks for one status and only ever reads', async () => {
    open();
    fireEvent.click(await screen.findByRole('combobox', { name: 'Status' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Failed' }));
    await waitFor(() => expect(callApi).toHaveBeenCalledWith('comms-monitor', { status: 'failed', limit: 50 }));
    expect(new Set(callApi.mock.calls.map(([action]) => action))).toEqual(new Set(['comms-monitor']));
  });

  it('offers a retry in Arabic when the read fails', async () => {
    callApi.mockRejectedValueOnce(new Error('offline'));
    open('ar');
    fireEvent.click(await screen.findByRole('button', { name: /إعادة|حاول/ }));
    expect(await screen.findByText('Mailbox full')).toBeTruthy();
  });
});
