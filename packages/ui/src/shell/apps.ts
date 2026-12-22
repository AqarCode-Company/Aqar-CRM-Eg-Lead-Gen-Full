/**
 * Where each application lives.
 *
 * The seven applications are separate deployments, so a navigation item that belongs to another
 * application has to be an absolute link. The base URLs come from `NEXT_PUBLIC_APP_URL_*` at build
 * time, which is the same mechanism the applications already use for the API base URL; the
 * fallbacks are the local development ports, so a developer running two applications side by side
 * gets working links without setting anything.
 *
 * `legacy` is the Vite application that still serves every route that has not migrated. It is
 * configured too, because until a route moves, its navigation item belongs to it.
 */

export type AppSlug =
  | 'venture-studio'
  | 'market-research'
  | 'solution-studio'
  | 'commercial-hub'
  | 'crm-sales'
  | 'delivery-success'
  | 'growth-operations';

/** Reads a public environment value without assuming which bundler is running. */
function env(value: string | undefined, fallback: string): string {
  return value && value.length > 0 ? value : fallback;
}

export const DEFAULT_APP_URLS: Record<AppSlug | 'legacy', string> = {
  'venture-studio': env(
    typeof process === 'undefined' ? undefined : process.env.NEXT_PUBLIC_APP_URL_VENTURE_STUDIO,
    'http://localhost:3101',
  ),
  'market-research': env(
    typeof process === 'undefined' ? undefined : process.env.NEXT_PUBLIC_APP_URL_MARKET_RESEARCH,
    'http://localhost:3102',
  ),
  'solution-studio': env(
    typeof process === 'undefined' ? undefined : process.env.NEXT_PUBLIC_APP_URL_SOLUTION_STUDIO,
    'http://localhost:3103',
  ),
  'commercial-hub': env(
    typeof process === 'undefined' ? undefined : process.env.NEXT_PUBLIC_APP_URL_COMMERCIAL_HUB,
    'http://localhost:3104',
  ),
  'crm-sales': env(
    typeof process === 'undefined' ? undefined : process.env.NEXT_PUBLIC_APP_URL_CRM_SALES,
    'http://localhost:3105',
  ),
  'delivery-success': env(
    typeof process === 'undefined' ? undefined : process.env.NEXT_PUBLIC_APP_URL_DELIVERY_SUCCESS,
    'http://localhost:3106',
  ),
  'growth-operations': env(
    typeof process === 'undefined' ? undefined : process.env.NEXT_PUBLIC_APP_URL_GROWTH_OPERATIONS,
    'http://localhost:3107',
  ),
  legacy: env(
    typeof process === 'undefined' ? undefined : process.env.NEXT_PUBLIC_APP_URL_LEGACY,
    'https://aqar-crm-pink.vercel.app',
  ),
};
