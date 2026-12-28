import { APP_HOSTS, DEV_PORTS, assetPrefixFor, type AppSlug } from '@aqar/ui/shell/apps';

/**
 * The product's one address.
 *
 * CRM & Sales answers it, and passes each path below on to the application that owns it. The browser
 * sees one address, so one Firebase session opens all seven applications. A screen is not reachable
 * for people until its first path segment is listed here; `tests/one-address.test.ts` holds this list
 * to the page files.
 */
export const ZONES: Record<Exclude<AppSlug, 'crm-sales'>, string[]> = {
  'market-research': ['competitors', 'evidence', 'research', 'systems'],
  'venture-studio': ['venture-studio', 'ideas', 'opportunity-discovery'],
  'solution-studio': ['solution-studio', 'briefs', 'solutions', 'templates'],
  'commercial-hub': ['commercial-hub', 'market-pricing', 'offer', 'proposals', 'websites'],
  'delivery-success': ['delivery-success', 'projects'],
  'growth-operations': [
    'growth-operations',
    'assistant',
    'campaigns',
    'channels',
    'imports',
    'jobs',
    'matching',
    'reports',
    'settings',
    'sign-in',
    'social',
    'workflows',
  ],
};

/** The application that owns a path of the product's address, or null when CRM & Sales does. */
export function zoneOf(pathname: string): keyof typeof ZONES | null {
  const [, first = '', second] = pathname.split('/');
  const owner = first === 'zones' ? second : Object.entries(ZONES).find(([, segments]) => segments.includes(first))?.[0];
  return owner && Object.hasOwn(ZONES, owner) ? (owner as keyof typeof ZONES) : null;
}

/** The API project's own host. */
export const API_HOST = 'https://api-aqar-crm.vercel.app';

type Rewrite = { source: string; destination: string };

/** Where an application's build answers: its deployed host, or its port on a developer's machine. */
function originOf(app: AppSlug, production: boolean, overrides: Partial<Record<AppSlug, string>>): string {
  return overrides[app] ?? (production ? APP_HOSTS[app] : `http://127.0.0.1:${DEV_PORTS[app]}`);
}

export function zoneRewrites({
  production,
  apiOrigin,
  overrides = {},
}: {
  production: boolean;
  /** The API to use instead of the deployed one. */
  apiOrigin?: string;
  overrides?: Partial<Record<AppSlug, string>>;
}): Rewrite[] {
  const zones = Object.entries(ZONES).flatMap(([name, segments]) => {
    const app = name as AppSlug;
    const origin = originOf(app, production, overrides);
    const assets = `${assetPrefixFor(app)}/_next/:path*`;
    return [
      { source: assets, destination: `${origin}${assets}` },
      // The bare path gets its own rule. On Vercel, `/:segment/:path*` with nothing after it reaches the
      // application as `/:segment/`, which Next.js answers with a relative 308 to `/:segment`; the
      // browser resolves that against this address and asks again, forever.
      ...segments.flatMap((segment) => [
        { source: `/${segment}`, destination: `${origin}/${segment}` },
        { source: `/${segment}/:path+`, destination: `${origin}/${segment}/:path+` },
      ]),
    ];
  });
  const api = apiOrigin ?? (production ? API_HOST : undefined);
  return api ? [...zones, { source: '/api/:path*', destination: `${api}/api/:path*` }] : zones;
}
