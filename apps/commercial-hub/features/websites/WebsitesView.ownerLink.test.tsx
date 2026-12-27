// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@aqar/i18n', () => {
  const useI18n = () => ({ t: (key: string) => key });
  return { useI18n, useOptionalI18n: useI18n };
});
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: 'ws-1' } }) }));

import { WebsitesView } from './WebsitesView';
import { buildersForDiscipline, outOfScopeWithOwners } from './websitesData';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ version: 1, plans: [], addons: [] }) }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * The owner link moves the reader to another discipline. The error filter is a builder from the
 * discipline that was on screen, so carrying it across filters out every error of the owner's
 * discipline - the reader lands on an empty list and has no way to tell why.
 */
describe('navigating to the owner of an out-of-scope line', () => {
  it('drops the error filter that belonged to the discipline it came from', () => {
    render(<WebsitesView />);

    fireEvent.click(screen.getByText('websites.section.errors'));
    const first = buildersForDiscipline('discipline:backend')[0];
    if (!first) throw new Error('this discipline carries no builder error, so the filter cannot be set');
    fireEvent.click(screen.getByRole('combobox', { name: 'websites.prompt.builder' }));
    fireEvent.click(within(screen.getByRole('listbox')).getByText(first.name));
    expect(screen.getByRole('combobox', { name: 'websites.prompt.builder' }).textContent).toContain(first.name);
    fireEvent.change(screen.getByPlaceholderText('websites.searchHint'), { target: { value: 'not-a-real-error' } });
    expect((screen.getByPlaceholderText('websites.searchHint') as HTMLInputElement).value).toBe('not-a-real-error');

    fireEvent.click(screen.getByText('websites.section.overview'));
    const ownerLine = outOfScopeWithOwners('discipline:backend').find((line) => line.ownerId && line.ownerId !== 'discipline:backend');
    expect(ownerLine).toBeDefined();
    const ownerLink = screen.getAllByRole('button').find((button) => button.textContent?.startsWith('websites.ownedBy'));
    expect(ownerLink).toBeDefined();
    fireEvent.click(ownerLink!);

    fireEvent.click(screen.getByText('websites.section.errors'));
    expect(screen.getByRole('combobox', { name: 'websites.prompt.builder' }).textContent).toContain('websites.allBuilders');
    expect((screen.getByPlaceholderText('websites.searchHint') as HTMLInputElement).value).toBe('');
  });
});
