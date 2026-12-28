/**
 * Where each application lives.
 *
 * The seven applications are separate deployments, so a navigation item that belongs to another
 * application has to be an absolute link. The deployed hosts are in one map below, keyed by
 * application, and a production build resolves every destination from it: there is no localhost
 * default anywhere on that path, because that is exactly how a deployed sidebar ended up sending
 * people to `http://localhost:3101`.
 *
 * A development build keeps the localhost ports instead, so a developer running two applications
 * side by side gets working links without setting anything. `NEXT_PUBLIC_APP_URL_*` still wins over
 * both when a deployment needs a different host.
 */

export type AppSlug =
  | 'venture-studio'
  | 'market-research'
  | 'solution-studio'
  | 'commercial-hub'
  | 'crm-sales'
  | 'delivery-success'
  | 'growth-operations';

/**
 * Where each application lives in production.
 *
 * One map, keyed by application, and the only place a cross-app destination comes from. These are
 * the deployed hosts, verified from outside; nothing else in the product may hardcode them.
 */
export const APP_HOSTS: Record<AppSlug, string> = {
  'crm-sales': 'https://aqar-crm-eg.vercel.app',
  'commercial-hub': 'https://aqar-commercial-hub.vercel.app',
  'delivery-success': 'https://aqar-delivery-success.vercel.app',
  'growth-operations': 'https://aqar-growth-operations.vercel.app',
  'market-research': 'https://aqar-market-research.vercel.app',
  'solution-studio': 'https://aqar-solution-studio.vercel.app',
  'venture-studio': 'https://aqar-venture-studio.vercel.app',
};

/**
 * The one address people use.
 *
 * The browser keeps a Firebase session per address, so seven addresses meant signing in seven times.
 * CRM & Sales answers this one and passes every other application's paths on to that application's
 * own host (`apps/crm-sales/zones.ts`). The hosts above keep serving, but a browser that opens one is
 * sent here by `oneAddressScript`.
 */
export const PRODUCT_ORIGIN = APP_HOSTS['crm-sales'];

/** The first screen of each application. No two applications may own the same path. */
export const APP_HOME: Record<AppSlug, string> = {
  'crm-sales': '/',
  'commercial-hub': '/commercial-hub',
  'delivery-success': '/delivery-success',
  'growth-operations': '/growth-operations',
  'market-research': '/competitors',
  'solution-studio': '/solution-studio',
  'venture-studio': '/venture-studio',
};

/** The prefix an application's scripts and styles are served under, so seven builds can share one address. */
export function assetPrefixFor(app: AppSlug): string | undefined {
  return app === 'crm-sales' ? undefined : `/zones/${app}`;
}

/**
 * An inline script for the page head: a page opened on the application's own host moves to the same
 * path on the product's address. It runs in the browser because the server cannot tell the two
 * apart: a request passed on from the product's address reaches it under its own host name as well.
 */
export function oneAddressScript(app: AppSlug): string {
  if (app === 'crm-sales') return '';
  const host = new URL(APP_HOSTS[app]).hostname;
  // The bare host (Vercel's "Visit" button) opens this application's first screen, not CRM & Sales's,
  // which is what "/" means on the product's address.
  const home = JSON.stringify(APP_HOME[app]);
  return `if(location.hostname===${JSON.stringify(host)})location.replace(${JSON.stringify(PRODUCT_ORIGIN)}+(location.pathname==="/"?${home}:location.pathname)+location.search+location.hash);`;
}

/** The ports each application runs on when a developer has more than one up. */
export const DEV_PORTS: Record<AppSlug, number> = {
  'venture-studio': 3101,
  'market-research': 3102,
  'solution-studio': 3103,
  'commercial-hub': 3104,
  'crm-sales': 3105,
  'delivery-success': 3106,
  'growth-operations': 3107,
};

/**
 * Reads a `NEXT_PUBLIC_*` value without assuming which bundler is running.
 *
 * The reference has to stay a static member expression - `process.env.NEXT_PUBLIC_APP_URL_CRM_SALES`
 * and not `process.env[name]` - because that is the form Next replaces at build time. The guard is
 * for the browser, where `process` does not exist at all.
 */
function publicEnv(read: () => string | undefined): string | undefined {
  try {
    const value = read();
    return value && value.length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A build is production unless it says, in so many words, that it is development.
 *
 * The asymmetry is deliberate: a build whose environment cannot be read must land on the deployed
 * hosts, never on a localhost port, because a wrong link that looks right is worse than one that
 * is obviously wrong.
 */
function isProductionBuild(): boolean {
  return publicEnv(() => process.env.NODE_ENV) !== 'development';
}

/**
 * The override each application's deployment may set, read the way a bundler can replace it.
 *
 * These are static member expressions on purpose: a computed lookup would survive into the client
 * bundle and find nothing there.
 */
const APP_URL_OVERRIDES: Record<AppSlug, string | undefined> = {
  'crm-sales': publicEnv(() => process.env.NEXT_PUBLIC_APP_URL_CRM_SALES),
  'commercial-hub': publicEnv(() => process.env.NEXT_PUBLIC_APP_URL_COMMERCIAL_HUB),
  'delivery-success': publicEnv(() => process.env.NEXT_PUBLIC_APP_URL_DELIVERY_SUCCESS),
  'growth-operations': publicEnv(() => process.env.NEXT_PUBLIC_APP_URL_GROWTH_OPERATIONS),
  'market-research': publicEnv(() => process.env.NEXT_PUBLIC_APP_URL_MARKET_RESEARCH),
  'solution-studio': publicEnv(() => process.env.NEXT_PUBLIC_APP_URL_SOLUTION_STUDIO),
  'venture-studio': publicEnv(() => process.env.NEXT_PUBLIC_APP_URL_VENTURE_STUDIO),
};

/**
 * Where each application lives for this build.
 *
 * A production build resolves every application to `PRODUCT_ORIGIN`, or to the deployment's override
 * when it sets one; there is no localhost fallback on that path at all, because that is how the
 * sidebar ended up sending people to `http://localhost:3101` from a deployed page. A development
 * build keeps the localhost ports, so two applications running side by side link to each other
 * without anyone setting anything.
 */
function resolveAppUrls(): Record<AppSlug, string> {
  const production = isProductionBuild();
  const urls = {} as Record<AppSlug, string>;
  for (const app of Object.keys(APP_HOSTS) as AppSlug[]) {
    const override = APP_URL_OVERRIDES[app];
    if (override) urls[app] = override;
    else if (production) urls[app] = PRODUCT_ORIGIN;
    else urls[app] = `http://localhost:${DEV_PORTS[app]}`;
  }
  return urls;
}

/**
 * The resolved base URL of every application, keyed by application.
 *
 * The name is kept for the callers that already read it; the value is now resolved rather than
 * defaulted, and in a production build no entry can be a localhost address.
 */
export const DEFAULT_APP_URLS: Record<AppSlug, string> = resolveAppUrls();
