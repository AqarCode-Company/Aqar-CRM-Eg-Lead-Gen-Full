import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_URLS, shellNavigation } from '@aqar/ui/shell';

/**
 * The CRM application serves its own screens.
 *
 * `SERVED` in `@aqar/ui/shell` is the one table that decides whether a sidebar item is a route
 * inside this application or a link out to whichever host answers it. With crm-sales listed for only
 * `/`, the application rendered six routes nobody could reach: every item sent the reader back to
 * the legacy app, which is the app looking unfinished while the routes behind it work.
 *
 * This asserts the other direction, item by item, because a navigation table is easy to edit and a
 * route that exists but is unreachable looks exactly like a route that was never built.
 */
const CRM_ROUTES = [
  '/',
  '/prospects',
  '/companies',
  '/contacts',
  '/opportunities',
  '/follow-ups',
  '/activities',
];

const t = (key: string) => key;

function itemsAt(pathname: string) {
  return shellNavigation({ currentApp: 'crm-sales', pathname, t }).flatMap((group) => group.items);
}

describe('the crm-sales navigation', () => {
  it.each(CRM_ROUTES)('%s is an internal route, not a link to another application', (route) => {
    // An internal item's href is the path itself; an item served elsewhere is an absolute URL to
    // that application, so this exact match is the assertion.
    const item = itemsAt(route).find((entry) => entry.href === route);
    expect(item, `no navigation item points at ${route}`).toBeTruthy();
    expect(item?.externalApp).toBeUndefined();
  });

  it('marks the page the reader is on, and only that one', () => {
    const items = itemsAt('/companies');
    const active = items.filter((item) => item.active);
    expect(active).toHaveLength(1);
    expect(active[0]!.href).toBe('/companies');
  });

  it('still sends a screen this application does not serve to the application that owns it', () => {
    const ideas = itemsAt('/companies').find((item) => item.href?.includes('/ideas'));
    expect(ideas?.href).toBe(`${DEFAULT_APP_URLS['venture-studio']}/ideas`);
    expect(ideas?.externalApp).toBe('venture-studio');
  });
});
