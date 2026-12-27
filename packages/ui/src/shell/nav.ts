import type { ComponentType } from 'react';
import {
  Activity as ActivityIcon,
  BarChart3,
  Boxes,
  Brain,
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
  Gauge,
  Globe,
  LayoutDashboard,
  Library,
  Lightbulb,
  ListChecks,
  Radar,
  Scale,
  Send,
  Settings,
  Share2,
  Tags,
  Sparkles,
  Target,
  Telescope,
  TrendingUp,
  Users,
  Workflow,
} from 'lucide-react';
import { APP_HOME, DEFAULT_APP_URLS, type AppSlug } from './apps';
import type { ShellNavGroup, ShellNavItem } from './AppShell';

/**
 * The navigation, in one place.
 *
 * Each item knows which application owns its screen, so one table is rendered by seven
 * applications without seven copies of the list.
 *
 * Two rules keep it honest:
 *   - an item links to the application that owns it, and `SERVED` below says which paths that
 *     application really answers. `tests/app-routes.test.ts` holds the two to the route files;
 *   - an item is marked as the current page only inside its own application. Every other item is a
 *     link to another application, and never pretends to be where the reader is.
 */

export interface ShellRoute {
  /** Stable key. */
  id: string;
  labelKey: string;
  icon: ComponentType<{ className?: string }>;
  /** The application that owns this screen and serves it. */
  owner: AppSlug;
  /** The path the owning application serves. */
  path: string;
}

export interface ShellRouteGroup {
  titleKey: string;
  items: ShellRoute[];
}

/** The routes, group by group. */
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
      { id: 'competitors-overview', labelKey: 'nav.competitorsOverview', icon: Gauge, owner: 'market-research', path: '/competitors/overview' },
      { id: 'competitors-compare', labelKey: 'nav.competitorsCompare', icon: Scale, owner: 'market-research', path: '/competitors/compare' },
      { id: 'competitors-insights', labelKey: 'nav.competitorsInsights', icon: TrendingUp, owner: 'market-research', path: '/competitors/insights' },
      { id: 'market-intelligence', labelKey: 'nav.marketIntelligence', icon: Brain, owner: 'market-research', path: '/competitors/intelligence' },
      { id: 'market-systems', labelKey: 'nav.marketSystems', icon: Boxes, owner: 'market-research', path: '/systems' },
      { id: 'evidence', labelKey: 'nav.evidence', icon: Library, owner: 'market-research', path: '/evidence' },
      { id: 'research', labelKey: 'nav.research', icon: FlaskConical, owner: 'market-research', path: '/research' },
      { id: 'opportunity-discovery', labelKey: 'nav.opportunityDiscovery', icon: Telescope, owner: 'venture-studio', path: '/opportunity-discovery' },
      { id: 'ideas', labelKey: 'nav.ideas', icon: Lightbulb, owner: 'venture-studio', path: '/ideas' },
      { id: 'assistant', labelKey: 'nav.assistant', icon: Sparkles, owner: 'growth-operations', path: '/assistant' },
      { id: 'campaigns', labelKey: 'nav.campaigns', icon: Send, owner: 'growth-operations', path: '/campaigns' },
      { id: 'jobs', labelKey: 'nav.jobs', icon: ListChecks, owner: 'growth-operations', path: '/jobs' },
      { id: 'social', labelKey: 'nav.social', icon: Share2, owner: 'growth-operations', path: '/social' },
      { id: 'websites', labelKey: 'nav.websites', icon: Globe, owner: 'commercial-hub', path: '/websites' },
      { id: 'proposals', labelKey: 'nav.proposals', icon: FileText, owner: 'commercial-hub', path: '/proposals' },
      { id: 'market-pricing', labelKey: 'nav.marketPricing', icon: Tags, owner: 'commercial-hub', path: '/market-pricing' },
      { id: 'briefs', labelKey: 'nav.briefs', icon: ClipboardList, owner: 'solution-studio', path: '/briefs' },
      { id: 'solutions', labelKey: 'nav.solutions', icon: Layers, owner: 'solution-studio', path: '/solutions' },
      { id: 'projects', labelKey: 'nav.projects', icon: FolderKanban, owner: 'delivery-success', path: '/projects' },
      { id: 'workflows', labelKey: 'nav.workflows', icon: Workflow, owner: 'growth-operations', path: '/workflows' },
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
 * The routes each application serves.
 *
 * `tests/app-routes.test.ts` fails when a navigation item is missing here, and when an entry here
 * has no page file behind it.
 */
export const SERVED: Record<AppSlug, string[]> = {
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
    '/systems',
  ],
  'venture-studio': ['/', '/venture-studio', '/ideas', '/opportunity-discovery'],
  'commercial-hub': ['/', '/commercial-hub', '/websites', '/websites/pricing', '/proposals', '/market-pricing'],
  'delivery-success': ['/', '/delivery-success', '/projects'],
  'growth-operations': [
    '/',
    '/growth-operations',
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
  'solution-studio': ['/', '/solution-studio', '/briefs', '/solutions', '/templates'],
};

function joinUrl(base: string, path: string): string {
  const trimmed = base.replace(/\/+$/, '');
  if (path === '/') return `${trimmed}/`;
  return `${trimmed}${path}`;
}

export interface ShellNavigationOptions {
  /** The application rendering the navigation. */
  currentApp: AppSlug;
  /** The current path, for marking the page. */
  pathname?: string;
  t: (path: string) => string;
  /**
   * Where each application answers. Widened from a complete map to a partial one so a deployment
   * that does not configure an application says so by leaving it out, instead of being handed a
   * localhost URL that is dead outside a developer's machine.
   */
  appUrls?: Partial<Record<AppSlug, string>>;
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
 * `ShellNavGroup` is unchanged for a host that builds its own groups: `title` and `items` still
 * carry everything the sidebar used to read, and `section` is the part that turns a group into a
 * titled, collapsible application section.
 */
export function shellNavigation({
  currentApp,
  pathname = '/',
  t,
  appUrls = DEFAULT_APP_URLS,
}: ShellNavigationOptions): ShellNavGroup[] {
  // A screen under another one, like `/competitors/compare` under `/competitors`, is itself the
  // current page, so only the longest path that holds the address is marked.
  const here = SHELL_ROUTES.flatMap((group) => group.items)
    .filter((route) => route.owner === currentApp)
    .filter((route) => pathname === route.path || (route.path !== '/' && pathname.startsWith(`${route.path}/`)))
    .reduce<ShellRoute | null>((longest, route) => (longest && longest.path.length >= route.path.length ? longest : route), null);
  const itemFor = (route: ShellRoute): ShellNavItem => {
    const host = route.owner;
    const isHere = host === currentApp;
    const active = route === here;
    const base = { id: route.id, label: t(route.labelKey), icon: route.icon, active };
    if (isHere) return { ...base, href: route.path };
    const url = appUrls[host];
    // An application with no configured URL keeps its items in the list, marked unavailable, so
    // the section still says what belongs to it instead of silently dropping it.
    if (!isConfigured(url)) return { ...base, unavailable: true };
    return { ...base, href: joinUrl(url, route.path), externalApp: host };
  };

  const itemsByApp = new Map<AppSlug, ShellNavItem[]>(SIDEBAR_APP_ORDER.map((app) => [app, []]));
  for (const group of SHELL_ROUTES) {
    for (const route of group.items) itemsByApp.get(route.owner)?.push(itemFor(route));
  }

  return SIDEBAR_APP_ORDER.map((app) => {
    const items = itemsByApp.get(app) ?? [];
    const current = app === currentApp;
    const base = appUrls[app];
    // Inside the application that renders the shell, a route is a path and always resolves; out
    // of it, a link needs that application's URL to resolve at all.
    const reachable = current || isConfigured(base);
    const href = current ? APP_HOME[app] : isConfigured(base) ? joinUrl(base, APP_HOME[app]) : undefined;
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
}
