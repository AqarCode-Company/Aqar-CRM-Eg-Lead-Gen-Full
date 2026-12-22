// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ uid: 'first-account' }));

vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: auth.uid } }) }));
vi.mock('@aqar/i18n', () => ({ useI18n: () => ({ locale: 'en', t: (key: string) => key }) }));

import { QuoteBuilder } from './QuoteBuilder';

const plans = [
  { id: 'design', nameEn: 'Design', nameAr: 'التصميم', priceEgp: 6000, deliveryDays: 5, includesEn: ['Page'], includesAr: ['صفحة'] },
  { id: 'start', nameEn: 'Start', nameAr: 'البداية', priceEgp: 9000, deliveryDays: 7, includesEn: ['Page'], includesAr: ['صفحة'] },
];
const addons = [
  { id: 'maintenance', nameEn: 'Maintenance', nameAr: 'صيانة', priceEgp: 500, unit: 'per_month', includesEn: [], includesAr: [] },
];

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ version: 1, plans, addons }) }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  auth.uid = 'first-account';
});

/**
 * The draft on this screen is one client's: their name, the scope they were quoted, the discount they were
 * given. An account replacement under a mounted route must not carry any of it to the next person, and the
 * sheet is the thing that would print it.
 */
describe('the quote draft across an account change', () => {
  it("discards the previous account's draft instead of showing it to the next one", async () => {
    const { rerender } = render(<QuoteBuilder />);
    const client = await screen.findByPlaceholderText('websites.proposal.clientPlaceholder');
    fireEvent.change(client, { target: { value: 'Client of the first account' } });
    expect((client as HTMLInputElement).value).toBe('Client of the first account');

    auth.uid = 'second-account';
    rerender(<QuoteBuilder />);

    await waitFor(() => {
      const field = screen.getByPlaceholderText('websites.proposal.clientPlaceholder') as HTMLInputElement;
      expect(field.value).toBe('');
    });
  });
});
