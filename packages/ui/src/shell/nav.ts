import type { ComponentType } from 'react';
import {
  Activity as ActivityIcon,
  BarChart3,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CalendarRange,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  FolderKanban,
  Layers,
  GitBranch,
  Globe,
  LayoutDashboard,
  Library,
  Lightbulb,
  ListChecks,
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
      { id: 'evidence', labelKey: 'nav.evidence', icon: Library, owner: 'market-research', path: '/evidence' },
      { id: 'research', labelKey: 'nav.research', icon: FlaskConical, owner: 'market-research', path: '/research' },
      { id: 'opportunity-discovery', labelKey: 'nav.opportunityDiscovery', icon: Radar, owner: 'venture-studio', path: '/opportunity-discovery' },
      { id: 'ideas', labelKey: 'nav.ideas', icon: Lightbulb, owner: 'venture-studio', path: '/ideas' },
      { id: 'assistant', labelKey: 'nav.assistant', icon: Sparkles, owner: 'growth-operations', path: '/assistant' },
      { id: 'campaigns', labelKey: 'nav.campaigns', icon: Send, owner: 'growth-operations', path: '/campaigns' },
      { id: 'jobs', labelKey: 'nav.jobs', icon: ListChecks, owner: 'growth-operations', path: '/jobs' },
      { id: 'social', labelKey: 'nav.social', icon: Share2, owner: 'growth-operations', path: '/social' },
      { id: 'websites', labelKey: 'nav.websites', icon: Globe, owner: 'commercial-hub', path: '/websites' },
      { id: 'proposals', labelKey: 'nav.proposals', icon: FileText, owner: 'commercial-hub', path: '/proposals' },
      { id: 'briefs', labelKey: 'nav.briefs', icon: ClipboardList, owner: 'solution-studio', path: '/briefs' },
      { id: 'solutions', labelKey: 'nav.solutions', icon: Layers, owner: 'solution-studio', path: '/solutions' },
      { id: 'projects', labelKey: 'nav.projects', icon: FolderKanban, owner: 'delivery-success', path: '/projects' },
      { id: 'workflows', labelKey: 'nav.workflows', icon: GitBranch, owner: 'growth-operations', path: '/workflows' },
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
    ],
  },
];

/**
 * The order the seven applications appear in the sidebar.
 *
 * The order is a product decision, not something the route table can supply: an application with
 * no route of its own still has a place in the list, so the list of applications has to be written
 * down. `SIDEBAR_APP_ORDER` is that one place, and it is typed against `AppSlug`, so adding an
 * eighth application does not silently leave it out of the sidebar - it fails to typecheck here.
 */
export const SIDEBAR_APP_ORDER: AppSlug[] = [
  'crm-sales',
  'commercial-hub',
  'solution-studio',
  'market-research',
  'venture-studio',
  'growth-operations',
  'delivery-success',
];

/**
 * Each application's name, in the reader's language.
 *
 * A section is titled with the application it belongs to, so the seven names are the one piece of
 * the sidebar that cannot come from the route table.
 */
export const APP_TITLE_KEYS: Record<AppSlug, string> = {
  'crm-sales': 'nav.apps.crmSales',
  'commercial-hub': 'nav.apps.commercialHub',
  'solution-studio': 'nav.apps.solutionStudio',
  'market-research': 'nav.apps.marketResearch',
  'venture-studio': 'nav.apps.ventureStudio',
  'growth-operations': 'nav.apps.growthOperations',
  'delivery-success': 'nav.apps.deliverySuccess',
};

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
    // The style reference for developers and design: served, but in no menu (decision 5).
    '/style',
  ],
  'market-research': [
    '/competitors',
    '/competitors/overview',
    '/competitors/import',
    '/competitors/compare',
    '/competitors/intelligence',
    '/competitors/insights',
    '/competitors/settings',
    '/evidence',
    '/research',
  ],
  'venture-studio': ['/', '/ideas', '/opportunity-discovery'],
  'commercial-hub': ['/', '/websites', '/websites/pricing', '/proposals'],
  'delivery-success': ['/', '/projects'],
  // Every growth-operations screen has a route in the app now, so none of these belongs to the
  // legacy host any more: sending the reader there would leave the application from its own sidebar.
  'growth-operations': [
    '/',
    '/assistant',
    '/campaigns',
    '/channels',
    '/imports',
    '/jobs',
    '/matching',
    '/reports',
    '/settings',
    '/social',
    '/workflows',
  ],
  'solution-studio': ['/', '/briefs', '/solutions', '/templates'],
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
  /**
   * The route ids that host can render itself. A screen built only in a Next application has no
   * legacy view, so its item links to the application instead of selecting a route that is blank.
   */
  hostRoutes?: ReadonlySet<string>;
  t: (path: string) => string;
  /**
   * Where each application answers. Widened from a complete map to a partial one so a deployment
   * that does not configure an application says so by leaving it out, instead of being handed a
   * localhost URL that is dead outside a developer's machine.
   */
  appUrls?: Partial<Record<AppSlug | 'legacy', string>>;
}

/** A URL that is actually configured: absent, empty and whitespace all mean "no application here". */
function isConfigured(url: string | undefined): url is string {
  return typeof url === 'string' && url.trim().length > 0;
}

/**
 * The navigation as the shell renders it: one section per application, in `SIDEBAR_APP_ORDER`.
 *
 * A section is titled with its application's name and holds exactly the routes that application
 * owns, so the list under a title is derived from the route table rather than kept beside it.
 *
 * A route with no application - the design-system reference - is not one of the seven sections, so
 * it keeps a plain group of its own after them.
 *
 * `ShellNavGroup` is unchanged for a host that builds its own groups: `title` and `items` still
 * carry everything the sidebar used to read, and `section` is the part that turns a group into a
 * titled, collapsible application section.
 */
export function shellNavigation({
  currentApp,
  pathname = '/',
  activeId,
  onSelect,
  hostRoutes,
  t,
  appUrls = DEFAULT_APP_URLS,
}: ShellNavigationOptions): ShellNavGroup[] {
  const itemFor = (route: ShellRoute): ShellNavItem => {
    const host = routeHost(route);
    const isHere = host === currentApp;
    const active = currentApp === 'legacy'
      ? route.id === activeId
      : isHere && (pathname === route.path || (route.path !== '/' && pathname.startsWith(`${route.path}/`)));
    const base = { id: route.id, label: t(route.labelKey), icon: route.icon, active };
    if (currentApp === 'legacy' && (!hostRoutes || hostRoutes.has(route.id))) {
      return { ...base, onSelect: onSelect ? () => onSelect(route.id) : undefined };
    }
    if (isHere) return { ...base, href: route.path };
    const url = appUrls[host];
    // An application with no configured URL keeps its items in the list, marked unavailable, so
    // the section still says what belongs to it instead of silently dropping it.
    if (!isConfigured(url)) return { ...base, unavailable: true };
    return { ...base, href: joinUrl(url, route.path), externalApp: host };
  };

  const itemsByApp = new Map<AppSlug, ShellNavItem[]>(SIDEBAR_APP_ORDER.map((app) => [app, []]));
  const platform: ShellNavItem[] = [];
  for (const group of SHELL_ROUTES) {
    for (const route of group.items) {
      const item = itemFor(route);
      if (route.owner === 'platform') platform.push(item);
      else itemsByApp.get(route.owner)?.push(item);
    }
  }

  // The application the reader is in. The legacy host has no application of its own, so the
  // section that holds the route it is showing stands in for it; a legacy screen outside the
  // route table marks no section, and every section then starts collapsed.
  const legacyRoute = currentApp === 'legacy'
    ? SHELL_ROUTES.flatMap((group) => group.items).find((route) => route.id === activeId)
    : undefined;
  const currentSection: AppSlug | 'legacy' = currentApp !== 'legacy'
    ? currentApp
    : legacyRoute && legacyRoute.owner !== 'platform'
      ? legacyRoute.owner
      : 'legacy';

  const sections: ShellNavGroup[] = SIDEBAR_APP_ORDER.map((app) => {
    const items = itemsByApp.get(app) ?? [];
    const current = app === currentSection;
    const base = appUrls[app];
    // Inside the application that renders the shell, a route is a path and always resolves; out
    // of it, a link needs that application's URL to resolve at all.
    const reachable = current || isConfigured(base);
    const first = items.find((item) => item.href);
    const href = first?.href ?? (reachable && base ? (current ? '/' : joinUrl(base, '/')) : undefined);
    return {
      title: t(APP_TITLE_KEYS[app]),
      items,
      section: {
        app,
        current,
        reachable,
        href,
        external: href ? !href.startsWith('/') : false,
      },
    };
  });

  return platform.length > 0
    ? [...sections, { title: t('nav.platform'), items: platform }]
    : sections;
}
