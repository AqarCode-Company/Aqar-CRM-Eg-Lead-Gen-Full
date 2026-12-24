// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { AppShell, shellLabels } from './AppShell';
import type { AppShellProps, ShellNavGroup } from './AppShell';

/**
 * The header contract.
 *
 * The shell is the one header every application renders, so this pins the set of controls it
 * carries and the order they sit in - the failure it exists to catch is a control quietly going
 * missing again, which is exactly what happened when the shell was first lifted out of the legacy
 * app and the frame came across without the controls inside it.
 *
 * The data a host supplies decides which controls render; what a host cannot supply is not drawn
 * empty. Both halves are asserted here: a host with a session and no reminders gets the search
 * trigger and the theme switch in the header and the language switch and sign out in the sidebar,
 * and no bell.
 */

// The strings the shell renders come from the shared dictionary, so the test reads it rather than
// hardcoding a copy that could drift from the one the reader sees.
const DICTIONARY = JSON.parse(readFileSync(join(process.cwd(), 'packages/i18n/src/ar.json'), 'utf8'));
function label(path: string): string {
  return path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown>)?.[key], DICTIONARY) as string;
}

afterEach(() => {
  cleanup();
  document.documentElement.classList.remove('dark');
  document.cookie = 'aqar_theme=; path=/; max-age=0';
  localStorage.clear();
});

const navGroups: ShellNavGroup[] = [
  {
    title: 'CRM',
    items: [
      { id: 'dashboard', label: 'Dashboard', href: '/', active: true },
      { id: 'contacts', label: 'Contacts', href: '/contacts' },
    ],
  },
];

function renderShell(overrides: Partial<Omit<AppShellProps, 'children'>> = {}) {
  const props: Omit<AppShellProps, 'children'> = {
    brand: { name: 'AqarCode CRM', tagline: 'CRM workspace' },
    navGroups,
    title: 'Dashboard',
    labels: shellLabels((key) => key),
    owner: { name: 'Mostafa', detail: 'mostafa@example.com' },
    onSignOut: () => {},
    ...overrides,
  };
  return render(
    <I18nProvider>
      <AppShell {...props}>
        <p>screen content</p>
      </AppShell>
    </I18nProvider>,
  );
}

/** The shell's controls inside one region, in document order. */
function controlsIn(selector: string): string[] {
  const region = document.querySelector(selector);
  if (!region) return ['<no region>'];
  return Array.from(region.querySelectorAll('[data-shell-control]')).map(
    (node) => node.getAttribute('data-shell-control') ?? '',
  );
}

describe('the shell header', () => {
  it('renders the search trigger and the theme switch for every host, in that order', () => {
    document.documentElement.classList.add('dark');
    renderShell();

    expect(controlsIn('.crm-shell-header')).toEqual(['search', 'theme']);
  });

  it('adds the reminders bell and the quick add around them when the host has them', () => {
    document.documentElement.classList.add('dark');
    renderShell({
      notifications: { snapshot: null, loading: false, error: false, onViewAll: () => {} },
      quickAdd: { label: 'Quick add', onSelect: () => {} },
    });

    // The legacy order: reminders, theme, the one primary action.
    expect(controlsIn('.crm-shell-header')).toEqual(['search', 'notifications', 'theme', 'quick-add']);
  });

  it('leaves the bell out entirely when the host has no reminder source', () => {
    renderShell();

    expect(document.querySelector('[data-shell-control="notifications"]')).toBeNull();
  });

  it('keeps the language switch and sign out in the sidebar footer', () => {
    renderShell();

    expect(controlsIn('.crm-shell-sidebar')).toEqual(['locale', 'sign-out']);
  });

  it('renders no sign-out control when the host owns no session', () => {
    renderShell({ onSignOut: undefined, owner: undefined });

    expect(document.querySelector('[data-shell-control="sign-out"]')).toBeNull();
    expect(document.querySelector('[data-shell-control="locale"]')).not.toBeNull();
  });

  it('switches the document theme and remembers the choice in the cookie the server reads', () => {
    document.documentElement.classList.add('dark');
    renderShell();

    const toggle = screen.getByRole('button', { name: label('app.switchToLight') });
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    fireEvent.click(toggle);

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.cookie).toContain('aqar_theme=light');
    expect(screen.getByRole('button', { name: label('app.switchToDark') })).toBeTruthy();
  });

  it('shows who is signed in and which screen they are on', () => {
    renderShell();

    expect(screen.getAllByText('Mostafa').length).toBeGreaterThan(0);
    expect(screen.getByText('mostafa@example.com')).toBeTruthy();
  });

  it('opens the palette on Cmd-K and lists every screen the sidebar lists', () => {
    renderShell();

    fireEvent.keyDown(window, { key: 'k', metaKey: true });

    expect(screen.getByRole('dialog', { name: label('app.paletteTitle') })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Contacts' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Dashboard' })).toBeTruthy();
  });

  it('points the search trigger at the palette it opens', () => {
    renderShell();

    const trigger = document.querySelector('[data-shell-control="search"]');
    const paletteId = trigger?.getAttribute('aria-controls');

    expect(paletteId).toBeTruthy();
    fireEvent.click(trigger as Element);
    expect(document.getElementById(paletteId as string)).not.toBeNull();
  });
});
