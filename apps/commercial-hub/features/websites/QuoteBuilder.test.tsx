// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ uid: 'first-account' }));

vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: auth.uid } }) }));
vi.mock('@aqar/i18n', () => {
  const useI18n = () => ({ locale: 'en', t: (key: string) => key });
  return { useI18n, useOptionalI18n: useI18n };
});
const timezone = vi.hoisted(() => ({ value: 'Africa/Cairo' as string | null }));
vi.mock('../workspace/useWorkspaceTimezone', () => ({ useWorkspaceTimezone: () => timezone.value }));

import { QuoteBuilder } from './QuoteBuilder';
import { promos } from './pricing';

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
  timezone.value = 'Africa/Cairo';
  vi.useRealTimers();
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

  it("does not let a promotion clear a discount the owner typed by hand", async () => {
    // One listbox per open control, so an option is clicked inside the box that holds it.
    const clickOption = (text: string) => {
      for (const box of screen.getAllByRole('listbox')) {
        const option = within(box).queryByText(text);
        if (option) { fireEvent.click(option); return; }
      }
      throw new Error(`option not found: ${text}`);
    };

    render(<QuoteBuilder />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /Maintenance/ }));
    fireEvent.click(screen.getByRole('combobox', { name: 'websites.quote.catalogue' }));
    const promo = promos().find((entry) => entry.requiresAnyAddon?.length);
    expect(promo).toBeDefined();
    clickOption(`${promo!.name_ar} · ${promo!.percent}%`);

    // Changing the kind alone is enough to make the discount the owner's decision.
    fireEvent.click(screen.getByRole('combobox', { name: 'websites.quote.discountKind' }));
    clickOption('websites.quote.amount');

    // Taking the add-on off must not withdraw a discount the promotion no longer owns.
    fireEvent.click(screen.getByRole('checkbox', { name: /Maintenance/ }));
    const value = screen.getByRole('spinbutton', { name: 'websites.quote.discountValue' }) as HTMLInputElement;
    expect(value.value).toBe(String(promo!.percent));
  });
});

/**
 * The refusal sentence names the add-on a promotion still needs. Once the owner adds it, the sentence
 * is no longer true: leaving it on screen tells them the promotion is refused while it is in fact
 * available, and the only way to find out is to pick it again.
 */
describe('a promotion refusal after the add-ons change', () => {
  it('clears an unrelated refusal without removing an eligible applied promotion', async () => {
    const clickOption = (text: string) => {
      for (const box of screen.getAllByRole('listbox')) {
        const option = within(box).queryByText(text);
        if (option) { fireEvent.click(option); return; }
      }
      throw new Error(`option not found: ${text}`);
    };

    render(<QuoteBuilder />);
    await screen.findByRole('checkbox', { name: /Maintenance/ });
    const referral = promos().find((entry) => !entry.requiresAnyAddon?.length);
    const bundle = promos().find((entry) => entry.requiresAnyAddon?.length);
    expect(referral).toBeDefined();
    expect(bundle).toBeDefined();

    fireEvent.click(screen.getByRole('combobox', { name: 'websites.quote.catalogue' }));
    clickOption(`${referral!.name_ar} · ${referral!.percent}%`);
    fireEvent.click(screen.getByRole('combobox', { name: 'websites.quote.catalogue' }));
    clickOption(`${bundle!.name_ar} · ${bundle!.percent}%`);
    expect(screen.queryByText(/promotion needs/)).not.toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: /Maintenance/ }));

    await waitFor(() => expect(screen.queryByText(/promotion needs/)).toBeNull());
    expect((screen.getByRole('spinbutton', { name: 'websites.quote.discountValue' }) as HTMLInputElement).value)
      .toBe(String(referral!.percent));
  });

  it('drops the refusal sentence once the add-on it names is on the quote', async () => {
    const clickOption = (text: string) => {
      for (const box of screen.getAllByRole('listbox')) {
        const option = within(box).queryByText(text);
        if (option) { fireEvent.click(option); return; }
      }
      throw new Error(`option not found: ${text}`);
    };

    render(<QuoteBuilder />);
    await screen.findByRole('checkbox', { name: /Maintenance/ });
    fireEvent.click(screen.getByRole('combobox', { name: 'websites.quote.catalogue' }));
    const promo = promos().find((entry) => entry.requiresAnyAddon?.length);
    expect(promo).toBeDefined();
    clickOption(`${promo!.name_ar} · ${promo!.percent}%`);

    expect(screen.queryByText(/promotion needs/)).not.toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: /Maintenance/ }));

    expect(screen.queryByText(/promotion needs/)).toBeNull();
  });
});

/**
 * The refusal sentence has to name the add-on in the reader's language. The price list spells the ids
 * bare and the catalogue spells them prefixed, and the tier decides which add-ons the quote even
 * offers - so a label looked up literally, or only among the tier's add-ons, comes out as a raw id.
 */
describe('the add-on a promotion names', () => {
  it('uses the published name whether the ids are prefixed or the tier does not offer it', async () => {
    const published = [
      { id: 'addon:maintenance', nameEn: 'Maintenance', nameAr: 'صيانة', priceEgp: 500, unit: 'per_month', includesEn: [], includesAr: [] },
    ];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ version: 1, plans, addons: published }) }));

    const clickOption = (text: string) => {
      for (const box of screen.getAllByRole('listbox')) {
        const option = within(box).queryByText(text);
        if (option) { fireEvent.click(option); return; }
      }
      throw new Error(`option not found: ${text}`);
    };

    render(<QuoteBuilder />);
    // The editor opens on the first tier, which does not offer maintenance at all, so the checkbox is
    // absent and the only way to name the add-on is the published catalogue.
    await screen.findByRole('combobox', { name: 'websites.quote.catalogue' });
    expect(screen.queryByRole('checkbox', { name: /Maintenance/ })).toBeNull();

    fireEvent.click(screen.getByRole('combobox', { name: 'websites.quote.catalogue' }));
    const promo = promos().find((entry) => entry.requiresAnyAddon?.length);
    expect(promo).toBeDefined();
    clickOption(`${promo!.name_ar} · ${promo!.percent}%`);

    const notice = screen.getByText(/promotion needs/);
    expect(notice.textContent).toContain('Maintenance');
    expect(notice.textContent).not.toContain('maintenance');
  });
});

describe('the dates on the draft sheet', () => {
  it('prints them in the workspace zone, and prints no sheet before that zone is known', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // The 17th in London, already the 18th in Riyadh.
    vi.setSystemTime(new Date('2026-12-17T22:30:00.000Z'));
    timezone.value = null;
    const { rerender } = render(<QuoteBuilder />);
    await screen.findByPlaceholderText('websites.proposal.clientPlaceholder');
    expect(screen.queryByText(/ديسمبر 2026/)).toBeNull();

    timezone.value = 'Asia/Riyadh';
    rerender(<QuoteBuilder />);
    expect(screen.getAllByText('18 ديسمبر 2026').length).toBeGreaterThan(0);

    timezone.value = 'Europe/London';
    rerender(<QuoteBuilder />);
    expect(screen.getAllByText('17 ديسمبر 2026').length).toBeGreaterThan(0);
  });
});
