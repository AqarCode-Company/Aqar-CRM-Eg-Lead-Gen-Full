import type { ComponentType } from 'react';
import {
  Activity as ActivityIcon,
  BarChart3,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CalendarRange,
  FileSpreadsheet,
  GitBranch,
  Globe,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  Palette,
  Radar,
  Send,
  Settings,
  Share2,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import { DEFAULT_APP_URLS, type AppSlug } from './apps';
import type { ShellNavGroup, ShellNavItem } from './AppShell';

/**
 * The navigation, in one place.
 *
 * It is the legacy sidebar - the same three groups, the same items, in the same order - because
 * that is the shell the product has always had and the one every application now renders. What is
 * new is that each item knows which application owns its screen
 * (`docs/architecture/migration/feature-inventory.md`) and which application serves it today, so
 * the same table can be rendered by seven applications and by the legacy app without seven copies
 * of the list.
 *
 * Two rules keep it honest:
 *   - an item links to the application that *serves* it, which is the owner once that route has
 *     migrated and the legacy app until then. `SERVED` below is the single place that decides it,
 *     so a route that moves is one line, not a hunt through seven navigation tables;
 *   - an item is marked as the current page only inside the application that serves it. Every other
 *     item is a link to another application, and never pretends to be where the reader is.
 */

/** The owner of a screen that is not a business application: the design-system reference. */
export type RouteOwner = AppSlug | 'platform';
/** Who renders a screen today: one of the seven applications, or the legacy app. */
export type RouteHost = AppSlug | 'legacy';

export interface ShellRoute {
  /** Stable key, and the legacy app's own route id. */
  id: string;
  labelKey: string;
  icon: ComponentType<{ className?: string }>;
  /** The application that owns this screen, from the feature inventory. */
  owner: RouteOwner;
  /** The path the owning application will serve. */
  path: string;
}

export interface ShellRouteGroup {
  titleKey: string;
  items: ShellRoute[];
}

/**
 * The legacy app's navigation, group by group.
 *
 * `path` is the legacy app's own URL for the screen, which is also the path the owning application
 * serves once the route migrates: the migration keeps URLs, so the same string is both.
 */
export const SHELL_ROUTES: ShellRouteGroup[] = [
  {
    titleKey: 'nav.groupWorkspace',
    items: [
      { id: 'dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard, owner: 'crm-sales', path: '/' },
      { id: 'prospects', labelKey: 'nav.prospects', icon: Target, owner: 'crm-sales', path: '/prospects' },
      { id: 'companies', labelKey: 'nav.companies', icon: Building2, owner: 'crm-sales', path: '/companies' },
      { id: 'contacts', labelKey: 'nav.contacts', icon: Users, owner: 'crm-sales', path: '/contacts' },
      { id: 'opportunities', labelKey: 'nav.opportunities', icon: GitBranch, owner: 'crm-sales', path: '/opportunities' },
      { id: 'follow-ups', labelKey: 'nav.followUps', icon: CalendarClock, owner: 'crm-sales', path: '/follow-ups' },
      { id: 'activities', labelKey: 'nav.activities', icon: ActivityIcon, owner: 'crm-sales', path: '/activities' },
    ],
  },
  {
    titleKey: 'nav.groupIntelligence',
    items: [
      { id: 'competitors', labelKey: 'nav.competitors', icon: Radar, owner: 'market-research', path: '/competitors' },
      { id: 'ideas', labelKey: 'nav.ideas', icon: Lightbulb, owner: 'venture-studio', path: '/ideas' },
      { id: 'assistant', labelKey: 'nav.assistant', icon: Sparkles, owner: 'growth-operations', path: '/assistant' },
      { id: 'campaigns', labelKey: 'nav.campaigns', icon: Send, owner: 'growth-operations', path: '/campaigns' },
      { id: 'jobs', labelKey: 'nav.jobs', icon: ListChecks, owner: 'growth-operations', path: '/jobs' },
      { id: 'social', labelKey: 'nav.social', icon: Share2, owner: 'growth-operations', path: '/social' },
      { id: 'websites', labelKey: 'nav.websites', icon: Globe, owner: 'commercial-hub', path: '/websites' },
      { id: 'channels', labelKey: 'nav.channels', icon: CalendarRange, owner: 'growth-operations', path: '/channels' },
      { id: 'matching', labelKey: 'nav.matching', icon: BriefcaseBusiness, owner: 'growth-operations', path: '/matching' },
    ],
  },
  {
    titleKey: 'nav.groupData',
    items: [
      { id: 'imports', labelKey: 'nav.imports', icon: FileSpreadsheet, owner: 'growth-operations', path: '/imports' },
      { id: 'reports', labelKey: 'nav.reports', icon: BarChart3, owner: 'growth-operations', path: '/reports' },
      { id: 'settings', labelKey: 'nav.settings', icon: Settings, owner: 'growth-operations', path: '/settings' },
      { id: 'style', labelKey: 'nav.style', icon: Palette, owner: 'platform', path: '/style' },
    ],
  },
];

/**
 * The routes each application serves today.
 *
 * This is the only place that decides where a navigation item points. A route that has migrated is
 * listed under its owner; every other item is served by the legacy app, which still answers all of
 * them. Adding a route here is what moves its nav item from the legacy app to the new one - and it
 * is also what makes that item able to show itself as the current page.
 */
export const SERVED: Record<AppSlug, string[]> = {
  // Every CRM screen has moved: the app has a route for each one, so leaving them on the legacy
  // host would send the reader out of the application from its own sidebar.
  'crm-sales': [
    '/',
    '/prospects',
    '/companies',
    '/contacts',
    '/opportunities',
    '/follow-ups',
    '/activities',
  ],
  'market-research': [
    '/competitors',
    '/competitors/overview',
    '/competitors/import',
    '/competitors/compare',
    '/competitors/intelligence',
    '/competitors/insights',
    '/competitors/settings',
  ],
  'venture-studio': ['/ideas'],
  'commercial-hub': ['/', '/websites', '/websites/pricing', '/proposals'],
  'delivery-success': ['/'],
  'growth-operations': ['/'],
  'solution-studio': ['/'],
};

/** Who answers a screen today. A screen no application serves is the legacy app's. */
export function routeHost(route: ShellRoute): RouteHost {
  if (route.owner === 'platform') return 'legacy';
  return SERVED[route.owner].includes(route.path) ? route.owner : 'legacy';
}

function joinUrl(base: string, path: string): string {
  const trimmed = base.replace(/\/+$/, '');
  if (path === '/') return `${trimmed}/`;
  return `${trimmed}${path}`;
}

export interface ShellNavigationOptions {
  /** The application rendering the navigation, or `legacy` for the app whose routes are state. */
  currentApp: AppSlug | 'legacy';
  /** The current path, for marking the page. Ignored by the legacy host, which passes `activeId`. */
  pathname?: string;
  /** The current route id, for the host whose navigation is a callback rather than a URL. */
  activeId?: string;
  /** The navigation callback, for that host. */
  onSelect?: (routeId: string) => void;
  t: (path: string) => string;
  appUrls?: Record<AppSlug | 'legacy', string>;
}

/**
 * The navigation as the shell renders it, for one application at one path.
 *
 * An item is a link when another application serves it and a callback when the host navigates by
 * state. `active` is true only for the item the host is actually on.
 */
export function shellNavigation({
  currentApp,
  pathname = '/',
  activeId,
  onSelect,
  t,
  appUrls = DEFAULT_APP_URLS,
}: ShellNavigationOptions): ShellNavGroup[] {
  return SHELL_ROUTES.map((group) => ({
    title: t(group.titleKey),
    items: group.items.map((route): ShellNavItem => {
      const host = routeHost(route);
      const isHere = host === currentApp;
      const active = currentApp === 'legacy'
        ? route.id === activeId
        : isHere && (pathname === route.path || (route.path !== '/' && pathname.startsWith(`${route.path}/`)));
      const base = { id: route.id, label: t(route.labelKey), icon: route.icon, active };
      if (currentApp === 'legacy') {
        return { ...base, onSelect: onSelect ? () => onSelect(route.id) : undefined };
      }
      if (isHere) return { ...base, href: route.path };
      const url = appUrls[host];
      return { ...base, href: joinUrl(url, route.path), externalApp: host };
    }),
  }));
}
