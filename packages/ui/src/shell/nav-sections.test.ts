import { describe, expect, it } from 'vitest';
import { APP_HOME, DEFAULT_APP_URLS, type AppSlug } from './apps';
import { APP_TITLE_KEYS, SERVED, SHELL_ROUTES, SIDEBAR_APP_ORDER, shellNavigation } from './nav';

/**
 * The sidebar's section model.
 *
 * The sidebar is one section per application: the application's name, and under it the routes that
 * application owns. Both halves come from the route table rather than from a second list kept
 * beside it, which is what these assertions hold in place - a route added to `SHELL_ROUTES` has to
 * appear under its owner without anyone editing the sidebar, and an application with no route has
 * to keep its section so it can still be reached.
 *
 * The two applications that had no navigation entry at all before this change are asserted by
 * name: `solution-studio` and `delivery-success` were unreachable because nothing linked to them,
 * and "unreachable" is indistinguishable from "not built" unless a test says which one it is.
 */

const t = (key: string) => key;

function sections(overrides: Partial<Parameters<typeof shellNavigation>[0]> = {}) {
  return shellNavigation({ currentApp: 'crm-sales', pathname: '/', t, ...overrides });
}

/** The seven application sections. */
function appSections(overrides: Partial<Parameters<typeof shellNavigation>[0]> = {}) {
  return sections(overrides).filter((group) => group.section);
}

describe('the seven sections', () => {
  it('is one section per application, in the order the sidebar shows them', () => {
    const apps = appSections().map((group) => group.section?.app);

    expect(apps).toEqual(['crm-sales', 'commercial-hub', 'solution-studio', 'market-research', 'venture-studio', 'growth-operations', 'delivery-success']);
    // The order is a list of the seven slugs, so it is complete by construction; this is the
    // assertion that keeps it complete when an eighth application is added, because the only other
    // registry of applications is the URL table.
    expect([...SIDEBAR_APP_ORDER].sort()).toEqual(
      Object.keys(DEFAULT_APP_URLS).sort(),
    );
  });

  it('titles each section with its application name, from the dictionary', () => {
    for (const group of appSections()) {
      const app = group.section?.app as AppSlug;
      expect(group.title).toBe(APP_TITLE_KEYS[app]);
      expect(APP_TITLE_KEYS[app]).toMatch(/^nav\.apps\./);
    }
  });

  it('puts every route under the application that owns it, in table order', () => {
    const all = appSections();
    for (const group of all) {
      const app = group.section?.app;
      const owned = SHELL_ROUTES.flatMap((entry) => entry.items).filter((route) => route.owner === app);
      expect(group.items.map((item) => item.id)).toEqual(owned.map((route) => route.id));
    }
  });

  it('gives every application its section, titled and reachable, with its own items', () => {
    const all = sections();
    for (const app of SIDEBAR_APP_ORDER) {
      const section = all.find((group) => group.section?.app === app);
      expect(section, `${app} has no section`).toBeTruthy();
      // The two applications that had no entry at all - solution-studio and delivery-success - now
      // carry their own screens, so no section is allowed to be a title with nothing under it.
      expect(section?.items.length, `${app} has an empty section`).toBeGreaterThan(0);
      // The application rendering the sidebar links to itself relatively; every other one is an
      // absolute destination from the URL map, and never a localhost one in this build.
      const href = section?.section?.href ?? '';
      if (app === 'crm-sales') expect(href).toBe('/');
      else expect(href.startsWith(`${DEFAULT_APP_URLS[app]}/`)).toBe(true);
      expect(section?.section?.reachable).toBe(true);
    }
  });

  it('keeps the design-system reference out of the sidebar', () => {
    // crm-sales serves /style for developers and design; it is in no menu on purpose.
    expect(sections().some((group) => group.items.some((item) => item.id === 'style'))).toBe(false);
  });
});

describe('which section is the one the reader is in', () => {
  it('marks the current application and no other', () => {
    const current = sections({ currentApp: 'market-research' }).filter((group) => group.section?.current);

    expect(current).toHaveLength(1);
    expect(current[0]?.section?.app).toBe('market-research');
  });

  it('navigates the title to the home of its application', () => {
    for (const group of appSections()) {
      const href = group.section?.href ?? '';
      const path = href.startsWith('/') ? href : new URL(href).pathname;
      expect(path).toBe(APP_HOME[group.section?.app as AppSlug]);
      expect(group.section?.external).toBe(!group.section?.current);
    }
  });

  it('sends the title of the application rendering the shell to a path, not another host', () => {
    const crm = sections({ currentApp: 'crm-sales', pathname: '/contacts' }).find((group) => group.section?.app === 'crm-sales');

    expect(crm?.section?.href).toBe('/');
    expect(crm?.section?.external).toBe(false);
  });
});

describe('the current page', () => {
  const marked = (pathname: string) =>
    sections({ currentApp: 'market-research', pathname })
      .flatMap((group) => group.items)
      .filter((item) => item.active)
      .map((item) => item.id);

  it('is the narrowest entry that holds the address, and one at most', () => {
    expect(marked('/competitors')).toEqual(['competitors']);
    expect(marked('/competitors/cmp-1')).toEqual(['competitors']);
    expect(marked('/competitors/compare')).toEqual(['competitors-compare']);
    expect(marked('/research/p-1/report')).toEqual(['research']);
  });

  it('gives every entry an icon of its own', () => {
    const icons = SHELL_ROUTES.flatMap((group) => group.items).map((route) => route.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });
});

describe('an application with no URL configured', () => {
  const appUrls = { ...DEFAULT_APP_URLS, 'venture-studio': '' };

  it('keeps the section and its links, and marks the links unavailable instead of pointing at a dead host', () => {
    const section = sections({ appUrls }).find((group) => group.section?.app === 'venture-studio');

    expect(section?.section?.reachable).toBe(false);
    expect(section?.section?.href).toBeUndefined();
    expect(section?.items.map((item) => item.id)).toEqual(['opportunity-discovery', 'ideas']);
    expect(section?.items[0]?.href).toBeUndefined();
    expect(section?.items.every((item) => item.unavailable)).toBe(true);
  });

  it('still resolves the links of the application rendering the shell, which are paths', () => {
    const crm = sections({ appUrls: { ...appUrls, 'crm-sales': '' } }).find((group) => group.section?.app === 'crm-sales');

    expect(crm?.items.every((item) => typeof item.href === 'string' && item.href.startsWith('/'))).toBe(true);
  });

  it('treats a missing entry the same as an empty one', () => {
    const { 'venture-studio': _omitted, ...rest } = appUrls;
    const section = sections({ appUrls: rest }).find((group) => group.section?.app === 'venture-studio');

    expect(section?.section?.reachable).toBe(false);
    expect(section?.items[0]?.unavailable).toBe(true);
  });
});

describe('what the sections do not change', () => {
  it('still serves every route the table lists, once', () => {
    const ids = sections().flatMap((group) => group.items.map((item) => item.id));

    // The same routes as the table, once each: a section moves a route under its application, it
    // does not add or lose one.
    expect([...ids].sort()).toEqual(SHELL_ROUTES.flatMap((group) => group.items).map((route) => route.id).sort());
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('still links a migrated route as a path inside the application that serves it', () => {
    const ideas = sections({ currentApp: 'venture-studio', pathname: '/ideas' })
      .flatMap((group) => group.items)
      .find((item) => item.id === 'ideas');

    expect(ideas?.href).toBe('/ideas');
    expect(ideas?.externalApp).toBeUndefined();
    expect(ideas?.active).toBe(true);
    expect(SERVED['venture-studio']).toContain('/ideas');
  });
});
