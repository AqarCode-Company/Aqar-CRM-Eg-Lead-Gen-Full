import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', async (original) => ({ ...(await original<object>()), callApi }));

import { AutomaticWorkPanel } from './AutomaticWorkPanel';

const idle = { total: 0, failed: 0, late: 0, lastSuccessAt: null, nextAt: null };
const monitor = {
  calendars: { total: 3, failed: 1, late: 2, lastSuccessAt: '2026-12-01T08:00:00Z', nextAt: '2026-12-01T11:00:00Z' },
  posts: idle,
  extractions: idle,
  problems: [
    { kind: 'calendars', id: 'f1', name: 'Nile suite', error: 'HTTP 404', at: '2026-12-01T09:00:00Z', retryAt: '2026-12-01T09:05:00Z' },
    { kind: 'extractions', id: 'j1', name: null, error: null, at: '2026-12-01T07:00:00Z', retryAt: null },
  ],
  hasMore: false,
};

beforeEach(() => {
  localStorage.clear();
  callApi.mockReset().mockResolvedValue(monitor);
});
afterEach(cleanup);
const open = (locale: 'ar' | 'en' = 'en') =>
  render(<I18nProvider initialLocale={locale}><AutomaticWorkPanel timezone="Africa/Cairo" /></I18nProvider>);

describe('the automatic work panel', () => {
  it('says what failed, why, and when it is tried again', async () => {
    open();
    expect(await screen.findByText('HTTP 404')).toBeTruthy();
    expect(screen.getByText(/Tried again on its own from/)).toBeTruthy();
    expect(screen.getByText('No reason was recorded.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open: Calendar sync' }).getAttribute('href')).toBe('/channels');
    expect(callApi.mock.calls.map(([action]) => action)).toEqual(['automation-monitor']);
  });

  it('says so when nothing failed', async () => {
    callApi.mockResolvedValue({ ...monitor, problems: [] });
    open();
    expect(await screen.findByText('Nothing has failed.')).toBeTruthy();
  });

  it('offers a retry in Arabic when the read fails', async () => {
    callApi.mockRejectedValueOnce(new Error('offline'));
    open('ar');
    fireEvent.click(await screen.findByRole('button', { name: /إعادة|حاول/ }));
    expect(await screen.findByText('HTTP 404')).toBeTruthy();
  });
});
