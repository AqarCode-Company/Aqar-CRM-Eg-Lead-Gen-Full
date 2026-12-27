// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));
vi.mock('@aqar/i18n', () => {
  const useI18n = () => ({ locale: 'en', t: (key: string) => key });
  return { useI18n, useOptionalI18n: useI18n };
});

import { CommercialCatalogPicker } from './CommercialCatalogPicker';

const entry = { id: 'e1', kind: 'package', sourceId: 'start', nameAr: 'بداية', nameEn: 'Starter', priceEgp: 12900 };
const show = () => {
  const onPick = vi.fn();
  render(<CommercialCatalogPicker plans={[]} addons={[]} onPick={onPick} />);
  return onPick;
};

beforeEach(() => callApi.mockReset());
afterEach(cleanup);

describe('the catalog picker', () => {
  it('puts a priced entry in the proposal, and will not offer one with no published price', async () => {
    callApi.mockResolvedValue({ catalog: [entry, { ...entry, id: 'e2', sourceId: 'custom', nameEn: 'Custom', priceEgp: null }] });
    const onPick = show();
    fireEvent.click(await screen.findByRole('button', { name: /Starter/ }));
    expect(onPick).toHaveBeenCalledWith('package', 'start');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Custom/ }).disabled).toBe(true);
  });

  it('tells an empty catalog from one that failed to load', async () => {
    callApi.mockResolvedValueOnce({ catalog: [] });
    show();
    expect(await screen.findByText('No catalog entries yet.')).toBeTruthy();
    cleanup();
    callApi.mockRejectedValueOnce(new Error('offline'));
    show();
    expect((await screen.findByRole('alert')).textContent).toBe('The catalog could not be loaded.');
    expect(screen.queryByText('No catalog entries yet.')).toBeNull();
  });
});
