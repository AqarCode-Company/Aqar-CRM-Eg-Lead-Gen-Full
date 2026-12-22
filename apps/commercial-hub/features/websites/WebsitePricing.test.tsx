// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ uid: 'ws-1' }));
vi.mock('@aqar/api-client', () => ({ callApi }));
vi.mock('@aqar/i18n', () => ({ useI18n: () => ({ locale: 'en', t: (key: string) => key }) }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: auth.uid } }) }));

import { PlanForm, WebsitePricing } from './WebsitePricing';
import type { EditableWebsitePlan } from './types';

const plan = (version: number, priceEgp: number): EditableWebsitePlan => ({
  id: 'start',
  nameEn: 'Start plan',
  nameAr: 'باقة البداية',
  priceEgp,
  deliveryDays: 5,
  includesEn: ['Landing page'],
  includesAr: ['صفحة هبوط'],
  version,
});

afterEach(() => { cleanup(); callApi.mockReset(); auth.uid = 'ws-1'; });

/**
 * The scenario the review described: a save lands while the form for that plan has been replaced, so the
 * parent installs a newer row under a form whose draft was built from the older one. If the form keeps its
 * draft, a name-only save republishes the old price under the new version - the server accepts it, because
 * the version is current.
 */
describe('a replacement plan form', () => {
  it('adopts the newer row instead of keeping a draft built from the older one', () => {
    const update = vi.fn();
    const { rerender } = render(<PlanForm plan={plan(1, 1200)} update={update} reload={vi.fn()} timezone="Africa/Cairo" />);

    const priceInput = () => screen.getAllByRole('spinbutton')[0] as HTMLInputElement;
    expect(priceInput().value).toBe('1200');

    rerender(<PlanForm plan={plan(2, 1800)} update={update} reload={vi.fn()} timezone="Africa/Cairo" />);

    expect(priceInput().value).toBe('1800');
  });
});


describe('the pricing editor across an account change', () => {
  it("never renders the previous account's catalogue while the next account is loading", async () => {
    callApi.mockImplementation((action: string) => action === 'website-pricing-admin'
      ? Promise.resolve({ plans: [plan(1, 1200)] })
      : Promise.resolve({ changes: [], nextBeforeVersion: null }));

    const { rerender } = render(<WebsitePricing timezone="Africa/Cairo" />);
    await waitFor(() => expect(screen.getByText('Start plan')).toBeTruthy());

    let release: (value: { plans: EditableWebsitePlan[] }) => void = () => {};
    const pending = new Promise<{ plans: EditableWebsitePlan[] }>((resolve) => { release = resolve; });
    callApi.mockImplementation((action: string) => action === 'website-pricing-admin' ? pending : Promise.resolve({ changes: [], nextBeforeVersion: null }));
    auth.uid = 'ws-2';
    rerender(<WebsitePricing timezone="Africa/Cairo" />);

    expect(screen.queryByText('Start plan')).toBeNull();
    expect(screen.getByRole('status', { name: 'Loading website pricing' })).toBeTruthy();
    release({ plans: [] });
    await pending;
  });
});
