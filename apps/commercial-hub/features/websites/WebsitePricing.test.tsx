// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@aqar/api-client', () => ({ callApi: vi.fn().mockResolvedValue({}) }));
vi.mock('@aqar/i18n', () => ({ useI18n: () => ({ locale: 'en' }) }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: 'ws-1' } }) }));

import { PlanForm } from './WebsitePricing';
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

afterEach(() => cleanup());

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
