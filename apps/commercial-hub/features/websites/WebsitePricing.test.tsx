// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ uid: 'ws-1' as string | null }));
vi.mock('@aqar/api-client', () => ({ callApi }));
vi.mock('@aqar/i18n', () => {
  const useI18n = () => ({ locale: 'en', t: (key: string) => key });
  return { useI18n, useOptionalI18n: useI18n };
});
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: auth.uid ? { uid: auth.uid } : null }) }));

import { PlanForm, WebsitePricing } from './WebsitePricing';
import type { EditableWebsitePlan } from '@aqar/contracts/website-pricing';

/** 'design' is the plan the editor opens on. */
const plan = (version: number, priceEgp: number): EditableWebsitePlan => ({
  id: 'design',
  nameEn: 'Design plan',
  nameAr: 'باقة التصميم',
  priceEgp,
  deliveryDays: 5,
  includesEn: ['Landing page'],
  includesAr: ['صفحة هبوط'],
  version,
});

/**
 * Every call answers. The plan form asks for its history on mount, so a mock left without a value
 * makes one test fail inside the next one's setup instead of failing on what it asserts.
 */
beforeEach(() => {
  callApi.mockReset();
  callApi.mockResolvedValue({ changes: [], nextBeforeVersion: null });
  auth.uid = 'ws-1';
});

afterEach(() => { cleanup(); });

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

/**
 * A pricing catalogue is an admin surface, so it must not be requested without an identity to request
 * it as. The paint that used to survive an account change is not observable here: React flushes the
 * effect that clears the catalogue before any assertion can see the frame in between.
 */
describe('the pricing editor across an account change', () => {
  it('asks the admin endpoint for nothing until there is an identity to ask with', () => {
    auth.uid = null;
    render(<WebsitePricing timezone="Africa/Cairo" />);

    expect(callApi).not.toHaveBeenCalledWith('website-pricing-admin', expect.anything(), expect.anything());
    expect(screen.getByRole('status', { name: 'Loading website pricing' })).toBeTruthy();
  });
});
