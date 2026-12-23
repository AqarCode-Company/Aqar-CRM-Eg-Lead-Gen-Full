/**
 * Decide whether a browser navigation rendered the requested app route rather than an
 * HTTP error, a loading placeholder, or the signed-out login gate.
 *
 * A successful HTTP response alone is not proof that a protected route rendered: Next.js can
 * redirect the root to a protected page that then renders LoginScreen. That screen must not be
 * counted as coverage of the authenticated app.
 */
export function appRouteRenderFailure({
  status,
  requestedUrl,
  expectedPath,
  finalUrl,
  hasMain,
  hasLoginForm,
  hasLoading,
  bodyText = '',
}) {
  if (!Number.isInteger(status)) return 'navigation returned no HTTP response';
  if (status < 200 || status >= 400) return `navigation returned HTTP ${status}`;

  let requested;
  let final;
  try {
    requested = new URL(requestedUrl);
    final = new URL(finalUrl);
  } catch {
    return 'navigation did not resolve to a valid URL';
  }
  if (requested.origin !== final.origin) {
    return `navigation left the app origin and ended at ${final.origin}`;
  }
  if (expectedPath) {
    const expected = new URL(expectedPath, requested);
    const normalizePath = (pathname) => pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
    if (normalizePath(final.pathname) !== normalizePath(expected.pathname)) {
      return `rendered ${final.pathname} instead of the expected route ${expected.pathname}`;
    }
  }
  const isExplicitLoginRoute = expectedPath && final.pathname.replace(/\/$/, '') === '/login';
  if (hasLoginForm && !isExplicitLoginRoute) {
    return 'rendered the signed-out login form instead of the authenticated app route';
  }
  if (hasLoading) return 'still rendered a loading state; route content did not settle';
  if (!hasMain) return 'did not render a main landmark for the requested app route';

  const normalizedBody = String(bodyText).replace(/\s+/g, ' ').trim();
  if (/application error: a client-side exception|internal server error/i.test(normalizedBody)) {
    return 'rendered an application error instead of the requested app route';
  }
  return null;
}
