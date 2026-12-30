// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ uid: 'first-account' }));

vi.mock('@aqar/api-client', () => ({ callApi }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: auth.uid } }) }));
vi.mock('@aqar/i18n', () => {
  const useI18n = () => ({ locale: 'en' });
  return { useI18n, useOptionalI18n: useI18n };
});

import { AddonForm, WebsiteAddonsEditor } from './WebsiteAddonsEditor';
import type { EditableWebsiteAddon } from '@aqar/contracts/website-pricing';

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
  it('publishes selected requirements and exclusions with the current version', async () => {
    const row = (id: string, nameEn: string): EditableWebsiteAddon => ({
      id, nameEn, nameAr: nameEn, unit: 'per_project', unitSuffixEn: 'per project', unitSuffixAr: '',
      priceEgp: 1000, floorEgp: null, highEgp: null, includesEn: [], includesAr: [], version: 4,
      requiresIds: [], excludesIds: [],
    });
    const addon = row('addon:a', 'A');
    const catalog = [addon, row('addon:b', 'B'), row('addon:c', 'C')];
    callApi.mockImplementation((endpoint: string, payload: Record<string, unknown>) =>
      endpoint === 'website-addons-history' ? Promise.resolve({ changes: [], nextBeforeVersion: null })
        : Promise.resolve({ addon: { ...addon, ...payload, version: 5 } }));
    const saved = vi.fn();
    render(<AddonForm addon={addon} catalog={catalog} timezone="Africa/Cairo" saved={saved} reload={vi.fn()} />);
    const selects = screen.getAllByRole('combobox', { name: 'Add an add-on' });
    fireEvent.click(selects[0]!);
    fireEvent.click(screen.getByRole('option', { name: 'B' }));
    fireEvent.click(selects[1]!);
    fireEvent.click(screen.getAllByRole('option', { name: 'C' }).at(-1)!);
    fireEvent.click(screen.getByRole('button', { name: 'Save and publish' }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(callApi).toHaveBeenCalledWith('website-addons-save', expect.objectContaining({
      id: 'addon:a', version: 4, requiresIds: ['addon:b'], excludesIds: ['addon:c'],
    }));
  });
  it('rebases an older draft and prevents its fields from being saved under a newer version', async () => {
    const row = (version: number, priceEgp: number): EditableWebsiteAddon => ({
      id: 'addon:maintenance', unit: 'per_month', unitSuffixEn: 'per month', unitSuffixAr: 'شهريًا',
      nameEn: 'Maintenance', nameAr: 'صيانة', priceEgp, includesEn: ['Updates'], includesAr: ['تحديثات'],
      version, floorEgp: 500, highEgp: 5000,
    });
    const saved = vi.fn();
    callApi.mockImplementation((endpoint: string) => endpoint === 'website-addons-history'
      ? Promise.resolve({ changes: [], nextBeforeVersion: null })
      : Promise.resolve({ addon: row(3, 1800) }));
    const { rerender } = render(<AddonForm addon={row(1, 1200)} timezone="Africa/Cairo" saved={saved} reload={vi.fn()} />);

    const priceInput = () => screen.getAllByRole('spinbutton')[0] as HTMLInputElement;
    const saveButton = () => screen.getByRole('button', { name: 'Save and publish' });
    expect(priceInput().value).toBe('1200');
    fireEvent.change(priceInput(), { target: { value: '1500' } });
    expect(priceInput().value).toBe('1500');
    expect((saveButton() as HTMLButtonElement).disabled).toBe(false);

    // A newer published row arrives while version-1 values are still in the local draft.
    // The render immediately blocks submission; the effect then explicitly rebases the draft.
    rerender(<AddonForm addon={row(2, 1800)} timezone="Africa/Cairo" saved={saved} reload={vi.fn()} />);
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => expect(priceInput().value).toBe('1800'));
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(saveButton());
    fireEvent.submit(saveButton().closest('form')!);
    expect(callApi).not.toHaveBeenCalledWith('website-addons-save', expect.anything());
    expect(saved).not.toHaveBeenCalled();
  });
  it('keeps the save confirmation when the successful row update reaches the form', async () => {
    const row = (version: number, priceEgp: number): EditableWebsiteAddon => ({
      id: 'addon:maintenance', unit: 'per_month', unitSuffixEn: 'per month', unitSuffixAr: 'شهريًا',
      nameEn: 'Maintenance', nameAr: 'صيانة', priceEgp, includesEn: ['Updates'], includesAr: ['تحديثات'],
      version, floorEgp: 500, highEgp: 5000,
    });
    callApi.mockImplementation((endpoint: string) => endpoint === 'website-addons-history'
      ? Promise.resolve({ changes: [], nextBeforeVersion: null })
      : Promise.resolve({ addon: row(2, 1500) }));
    const Editor = () => {
      const [current, setCurrent] = useState(row(1, 1200));
      return <AddonForm addon={current} timezone="Africa/Cairo" saved={setCurrent} reload={vi.fn()} />;
    };
    render(<Editor />);

    fireEvent.change(screen.getAllByRole('spinbutton')[0]!, { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and publish' }));

    expect((await screen.findByRole('status')).textContent?.toLowerCase()).toContain('saved');
  });

});
