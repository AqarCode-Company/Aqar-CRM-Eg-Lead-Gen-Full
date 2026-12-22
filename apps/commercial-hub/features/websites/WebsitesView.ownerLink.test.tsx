// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@aqar/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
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
    const scoped = buildersForDiscipline('discipline:backend');
    expect(scoped.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('combobox', { name: 'websites.prompt.builder' }));
    fireEvent.click(within(screen.getByRole('listbox')).getByText(scoped[0].name));
    expect(screen.getByRole('combobox', { name: 'websites.prompt.builder' }).textContent).toContain(scoped[0].name);

    fireEvent.click(screen.getByText('websites.section.overview'));
    const ownerLine = outOfScopeWithOwners('discipline:backend').find((line) => line.ownerId && line.ownerId !== 'discipline:backend');
    expect(ownerLine).toBeDefined();
    const ownerLink = screen.getAllByRole('button').find((button) => button.textContent?.startsWith('websites.ownedBy'));
    expect(ownerLink).toBeDefined();
    fireEvent.click(ownerLink!);

    fireEvent.click(screen.getByText('websites.section.errors'));
    expect(screen.getByRole('combobox', { name: 'websites.prompt.builder' }).textContent).toContain('websites.allBuilders');
  });
});
