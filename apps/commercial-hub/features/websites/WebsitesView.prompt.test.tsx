// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@aqar/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: 'ws-1' } }) }));

import { WebsitesView } from './WebsitesView';
import { buildersCatalogue, buildersForDiscipline } from './websitesData';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ version: 1, plans: [], addons: [] }) }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * The builder list under Errors is the builders that carry an error in the discipline - that is what the
 * filter is for. The prompt selector is a different question: it offers every tool the export supports, so
 * a prompt can be written for a tool that simply has no indexed error yet.
 */
describe('the prompt builder selector', () => {
  it('offers every builder in the catalogue, not only the ones with an error in this discipline', () => {
    render(<WebsitesView />);
    fireEvent.click(screen.getByText('websites.section.prompt'));

    // The control is a listbox that opens on click, so its options are only in the document while it is open.
    fireEvent.click(screen.getByRole('combobox', { name: 'websites.prompt.builder' }));
    const options = screen.getAllByRole('option').map((option) => option.textContent ?? '');
    const catalogue = buildersCatalogue().map((builder) => builder.name);
    const scoped = buildersForDiscipline('discipline:backend').map((builder) => builder.name);
    const offered = catalogue.filter((name) => options.some((option) => option.includes(name)));

    expect(offered.length).toBe(catalogue.length);
    expect(scoped.length).toBeLessThan(catalogue.length);
  });
});
