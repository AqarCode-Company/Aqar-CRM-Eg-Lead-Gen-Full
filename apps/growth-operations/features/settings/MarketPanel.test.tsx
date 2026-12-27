// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MarketEntry } from '../crm/types';

const mocks = vi.hoisted(() => ({ createSector: vi.fn(), setMarketParent: vi.fn() }));
vi.mock('../crm/crmService', () => mocks);

import { I18nProvider } from '@aqar/i18n';
import { MarketPanel } from './MarketPanel';

const entry = (id: string, level: MarketEntry['level'], parentId: string | null): MarketEntry => ({
  id, level, parentId, ownerId: 'u1', code: id, nameAr: id, nameEn: id, sortOrder: 1, isActive: true, createdAt: null, updatedAt: null,
});

const show = (markets: MarketEntry[]) =>
  render(
    <I18nProvider>
      <MarketPanel
        ownerId="u1"
        markets={markets}
        busy={false}
        run={async (change) => {
          await change();
          return true;
        }}
      />
    </I18nProvider>,
  );

describe('the market tree in settings', () => {
  beforeEach(() => {
    mocks.createSector.mockReset().mockResolvedValue(undefined);
  });
  afterEach(cleanup);

  it('nests a type under its niche and its business, and keeps a type with no niche on screen', () => {
    show([entry('proptech', 'business', null), entry('stays', 'niche', 'proptech'), entry('hotels', 'type', 'stays'), entry('travel', 'type', null)]);
    const item = (name: string) => screen.getAllByText(name, { selector: 'span.font-medium' })[0]?.closest('li');
    expect(item('proptech')?.contains(item('stays') ?? null)).toBe(true);
    expect(item('stays')?.contains(item('hotels') ?? null)).toBe(true);
    expect(item('proptech')?.contains(item('travel') ?? null)).toBe(false);
    expect(item('travel')).toBeTruthy();
  });

  it('adds a type without a niche as a type with no parent', async () => {
    const { container } = show([]);
    const [code, nameAr, nameEn] = [...container.querySelectorAll('form input:not(.sr-only)')] as HTMLInputElement[];
    for (const [field, value] of [[code, ' Resorts '], [nameAr, 'منتجعات'], [nameEn, 'Resorts']] as const) {
      fireEvent.change(field as HTMLInputElement, { target: { value } });
    }
    fireEvent.submit(container.querySelector('form') as HTMLFormElement);
    await waitFor(() => expect(mocks.createSector).toHaveBeenCalledTimes(1));
    expect(mocks.createSector).toHaveBeenCalledWith('u1', expect.objectContaining({ level: 'type', parentId: null, code: 'resorts' }));
  });
});
