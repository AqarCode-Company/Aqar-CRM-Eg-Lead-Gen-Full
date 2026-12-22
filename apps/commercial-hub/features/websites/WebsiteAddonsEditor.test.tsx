// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));
vi.mock('@aqar/i18n', () => ({ useI18n: () => ({ locale: 'en', t: (key: string) => key }) }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: 'ws-1' } }) }));

import { AddonForm } from './WebsiteAddonsEditor';
import type { EditableWebsiteAddon } from './types';

const addon = (version: number, priceEgp: number): EditableWebsiteAddon => ({
  id: 'addon:maintenance',
  unit: 'per_month',
  unitSuffixEn: 'per month',
  unitSuffixAr: 'شهريًا',
  nameEn: 'Maintenance',
  nameAr: 'صيانة',
  priceEgp,
  includesEn: ['Updates'],
  includesAr: ['تحديثات'],
  version,
  floorEgp: 500,
  highEgp: 5000,
});

beforeEach(() => {
  callApi.mockReset();
  callApi.mockResolvedValue({ changes: [], nextBeforeVersion: null });
});

afterEach(() => { cleanup(); });

/**
 * The plan form's lost update, in the add-on editor: the request carries the version the row is at
 * now, so a draft built from an older row must not survive a newer one arriving. If it does, a save
 * overwrites the newer price with the older figures and the server has no reason to refuse it.
 */
describe('an add-on form under a newer row', () => {
  it('adopts the newer row instead of republishing its own draft under the newer version', () => {
    const { rerender } = render(<AddonForm addon={addon(1, 1200)} timezone="Africa/Cairo" saved={vi.fn()} reload={vi.fn()} />);

    const priceInput = () => screen.getAllByRole('spinbutton')[0] as HTMLInputElement;
    expect(priceInput().value).toBe('1200');

    rerender(<AddonForm addon={addon(2, 1800)} timezone="Africa/Cairo" saved={vi.fn()} reload={vi.fn()} />);

    expect(priceInput().value).toBe('1800');
  });
});
