// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@aqar/i18n', () => {
  const useI18n = () => ({ t: (key: string) => key });
  return { useI18n, useOptionalI18n: useI18n };
});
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

  it('keeps the prompt tool and the error filter apart', () => {
    render(<WebsitesView />);
    fireEvent.click(screen.getByText('websites.section.prompt'));
    fireEvent.click(screen.getByRole('combobox', { name: 'websites.prompt.builder' }));
    // A tool the error filter does not offer for this discipline: choosing it for a prompt must not
    // become the filter's selection, which is what a shared state did.
    const scoped = new Set(buildersForDiscipline('discipline:backend').map((builder) => builder.name));
    const other = buildersCatalogue().find((builder) => !scoped.has(builder.name));
    expect(other).toBeDefined();
    fireEvent.click(within(screen.getByRole('listbox')).getByText(other!.name));

    fireEvent.click(screen.getByText('websites.section.errors'));
    // With one shared selection the filter would be filtering by a tool it does not offer, and every
    // builder error in the discipline would disappear: the count would read 0.
    const results = screen.getByText(/websites\.results/);
    expect(results.textContent?.trim().startsWith('0 /')).toBe(false);
  });
});
