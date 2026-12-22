// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ uid: 'first-account' }));

vi.mock('@aqar/api-client', () => ({ callApi }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: auth.uid } }) }));
vi.mock('@aqar/i18n', () => ({ useI18n: () => ({ locale: 'en' }) }));

import { AddonForm, WebsiteAddonsEditor } from './WebsiteAddonsEditor';
import type { EditableWebsiteAddon } from './types';

const addon = {
  id: 'extra-page',
  nameEn: 'Extra page',
  nameAr: 'صفحة إضافية',
  priceEgp: 900,
  floorEgp: 900,
  highEgp: 1200,
  unit: 'one_time' as const,
  deliveryDays: 2,
  includesEn: [],
  includesAr: [],
  version: 1,
  updatedAt: null,
  updatedBy: null,
};

afterEach(() => {
  cleanup();
  callApi.mockReset();
  auth.uid = 'first-account';
});

/**
 * The add-ons editor is a permission surface. When the signed-in account changes under a mounted
 * route, the add-ons and their audit details loaded for the previous account must not stay on screen:
 * the editor has to clear them and ask again under the new token.
 */
describe('the add-ons editor across an account change', () => {
  it("clears the previous account's add-ons before the replacement arrives", async () => {
    callApi.mockResolvedValue({ addons: [addon] });

    const { rerender } = render(<WebsiteAddonsEditor timezone="Africa/Cairo" />);
    await waitFor(() => expect(screen.getByText('Extra page')).toBeTruthy());
    expect(callApi).toHaveBeenCalledTimes(1);

    // The replacement request stays pending, so the assertion below can only pass if the editor cleared
    // the previous account's catalogue itself rather than waiting for the new list to replace it.
    let release: (value: { addons: never[] }) => void = () => {};
    const pending = new Promise<{ addons: never[] }>((resolve) => { release = resolve; });
    callApi.mockReturnValue(pending);

    auth.uid = 'second-account';
    rerender(<WebsiteAddonsEditor timezone="Africa/Cairo" />);

    await waitFor(() => expect(screen.queryByText('Extra page')).toBeNull());
    expect(callApi).toHaveBeenCalledTimes(2);

    release({ addons: [] });
    await pending;
  });
});

/**
 * The plan form's lost update, in the add-on editor: the request carries the version the row is at
 * now, so a draft built from an older row must not survive a newer one arriving. If it does, a save
 * overwrites the newer price with the older figures and the server has no reason to refuse it.
 */
describe('an add-on form under a newer row', () => {
  it('adopts the newer row instead of republishing its own draft under the newer version', () => {
    const row = (version: number, priceEgp: number): EditableWebsiteAddon => ({
      id: 'addon:maintenance', unit: 'per_month', unitSuffixEn: 'per month', unitSuffixAr: 'شهريًا',
      nameEn: 'Maintenance', nameAr: 'صيانة', priceEgp, includesEn: ['Updates'], includesAr: ['تحديثات'],
      version, floorEgp: 500, highEgp: 5000,
    });
    // The form asks for its history on mount; a mock with no value throws inside the render.
    callApi.mockResolvedValue({ changes: [], nextBeforeVersion: null });
    const { rerender } = render(<AddonForm addon={row(1, 1200)} timezone="Africa/Cairo" saved={vi.fn()} reload={vi.fn()} />);

    const priceInput = () => screen.getAllByRole('spinbutton')[0] as HTMLInputElement;
    expect(priceInput().value).toBe('1200');

    rerender(<AddonForm addon={row(2, 1800)} timezone="Africa/Cairo" saved={vi.fn()} reload={vi.fn()} />);

    expect(priceInput().value).toBe('1800');
  });
});
