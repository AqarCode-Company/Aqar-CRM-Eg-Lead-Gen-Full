// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { AppShell, shellLabels } from './AppShell';
import type { AppShellProps, ShellNavGroup } from './AppShell';
import { shellNavigation } from './nav';

/**
 * The sidebar's sections, as a reader operates them.
 *
 * The model is asserted in `nav-sections.test.ts`; this is the behaviour on top of it: the section
 * for the application you are in is open and the others are closed, the chevron opens and closes a
 * section without navigating, the application's name does navigate, and what a reader opened stays
 * open when they come back within the same session.
 *
 * The disclosure is asserted the way a screen reader meets it - `aria-expanded` on the button,
 * `aria-controls` pointing at the list it owns, and the list hidden from the accessibility tree and
 * from tab order while it is closed - because a section that merely looks closed is still seven
 * items of navigation for someone on a keyboard.
 */

const DICTIONARY = JSON.parse(readFileSync(join(process.cwd(), 'packages/i18n/src/ar.json'), 'utf8'));
function label(path: string): string {
  return path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown>)?.[key], DICTIONARY) as string;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

/** The real navigation for one application, with the host's router replaced by a recorder. */
function navFor(currentApp: 'crm-sales' | 'commercial-hub', pathname = '/') {
  return shellNavigation({ currentApp, pathname, t: label });
}

const opened: string[] = [];

function Host({ currentApp, pathname }: { currentApp: 'crm-sales' | 'commercial-hub'; pathname?: string }) {
  const navGroups = navFor(currentApp, pathname);
  const Link = ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a
      {...rest}
      href={href}
      onClick={(event) => {
        event.preventDefault();
        opened.push(href);
      }}
    >
      {children}
    </a>
  );
  const props: Omit<AppShellProps, 'children'> = {
    brand: { name: 'AqarCode CRM', tagline: 'CRM workspace' },
    navGroups,
    title: 'Dashboard',
    labels: shellLabels(label),
    linkComponent: Link,
  };
  return (
    <I18nProvider initialLocale="ar">
      <AppShell {...props}>
        <p>screen content</p>
      </AppShell>
    </I18nProvider>
  );
}

function sectionOf(app: string): HTMLElement {
  const name = label(`nav.apps.${app}`);
  const link = screen.queryByRole('link', { name });
  const heading = link ?? screen.getByText(name);
  return heading.closest('.crm-shell-nav-group') as HTMLElement;
}

function toggleOf(app: string): HTMLElement {
  const section = sectionOf(app);
  const button = section.querySelector('button[aria-controls]');
  if (!button) throw new Error(`no disclosure for ${app}`);
  return button as HTMLElement;
}

function listOf(app: string): HTMLElement {
  const id = toggleOf(app).getAttribute('aria-controls') as string;
  const list = document.getElementById(id);
  if (!list) throw new Error(`no list for ${app}`);
  return list;
}

describe('the sidebar sections', () => {
  it('opens the section of the application the reader is in and closes the others', () => {
    render(<Host currentApp="crm-sales" />);

    expect(toggleOf('crmSales').getAttribute('aria-expanded')).toBe('true');
    expect(listOf('crmSales').hasAttribute('hidden')).toBe(false);
    expect(screen.getByRole('link', { name: label('nav.contacts') })).toBeTruthy();

    expect(toggleOf('commercialHub').getAttribute('aria-expanded')).toBe('false');
    expect(listOf('commercialHub').hasAttribute('hidden')).toBe(true);
    // Hidden means hidden: a closed section's rows are not links a keyboard can reach.
    expect(screen.queryByRole('link', { name: label('nav.websites') })).toBeNull();
  });

  it('opens a closed section on its chevron and closes it again, without navigating', () => {
    opened.length = 0;
    render(<Host currentApp="crm-sales" />);
    const toggle = toggleOf('commercialHub');

    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(listOf('commercialHub').hasAttribute('hidden')).toBe(false);
    expect(opened).toEqual([]);

    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(listOf('commercialHub').hasAttribute('hidden')).toBe(true);
    expect(opened).toEqual([]);
  });

  it('loads the home of another application from its name, without the router', () => {
    opened.length = 0;
    render(<Host currentApp="crm-sales" />);

    const link = screen.getByRole('link', { name: label('nav.apps.commercialHub') });
    fireEvent.click(link);

    expect(link.getAttribute('href')).toBe(navFor('crm-sales').find((group) => group.section?.app === 'commercial-hub')?.section?.href);
    // Another application is another build: the host's router must not be asked to open it.
    expect(opened).toEqual([]);
  });

  it('leaves focus on the chevron it was pressed on', () => {
    render(<Host currentApp="crm-sales" />);
    const toggle = toggleOf('ventureStudio');

    toggle.focus();
    fireEvent.click(toggle);

    expect(document.activeElement).toBe(toggle);
  });

  it('closes the section of the application the reader is in, and keeps it closed', () => {
    render(<Host currentApp="crm-sales" />);
    const toggle = toggleOf('crmSales');

    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(listOf('crmSales').hasAttribute('hidden')).toBe(true);
  });

  it('remembers an opened section across a navigation within the session', () => {
    const first = render(<Host currentApp="crm-sales" />);
    fireEvent.click(toggleOf('ventureStudio'));
    expect(toggleOf('ventureStudio').getAttribute('aria-expanded')).toBe('true');
    first.unmount();

    // The next screen is a fresh document render - the shell is a client component in a full page
    // load - and the section the reader opened is still open.
    render(<Host currentApp="crm-sales" pathname="/contacts" />);

    expect(toggleOf('ventureStudio').getAttribute('aria-expanded')).toBe('true');
  });

  it('names each disclosure after its section, so seven chevrons are not seven identical buttons', () => {
    render(<Host currentApp="crm-sales" />);

    expect(screen.getByRole('button', { name: `${label('nav.apps.crmSales')} · ${label('nav.collapseSection')}` })).toBeTruthy();
    expect(screen.getByRole('button', { name: `${label('nav.apps.commercialHub')} · ${label('nav.expandSection')}` })).toBeTruthy();
  });
});

describe('a section whose application has no URL', () => {
  it('shows its title and its links, and the links cannot be followed', () => {
    const navGroups: ShellNavGroup[] = shellNavigation({
      currentApp: 'crm-sales',
      t: label,
      appUrls: { 'crm-sales': 'http://localhost:3105' },
    });
    render(
      <I18nProvider initialLocale="ar">
        <AppShell
          brand={{ name: 'AqarCode CRM' }}
          navGroups={navGroups}
          title="Dashboard"
          labels={shellLabels(label)}
        >
          <p>screen content</p>
        </AppShell>
      </I18nProvider>,
    );

    // The section is there and titled, and opening it shows the route it holds.
    const section = sectionOf('ventureStudio');
    expect(section).toBeTruthy();
    fireEvent.click(toggleOf('ventureStudio'));
    const list = listOf('ventureStudio');
    expect(list.textContent).toContain(label('nav.ideas'));

    // The row says it cannot be followed, and it is not an anchor: nothing points at a dead host.
    const row = Array.from(list.querySelectorAll('[aria-disabled="true"]')).find((item) => item.textContent?.includes(label('nav.ideas')));
    expect(row?.getAttribute('title')).toBe(label('nav.unavailable'));
    expect(row?.textContent).toContain(label('nav.ideas'));
    expect(list.querySelector('a')).toBeNull();
    expect(screen.queryByRole('link', { name: label('nav.ideas') })).toBeNull();
  });
});
