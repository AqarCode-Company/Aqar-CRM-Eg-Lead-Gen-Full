/**
 * Decide whether a browser navigation rendered the requested app route rather than an
 * HTTP error, a loading placeholder, or the signed-out login gate.
 *
 * A successful HTTP response alone is not proof that a protected route rendered: Next.js can
 * redirect the root to a protected page that then renders LoginScreen. That screen must not be
 * counted as coverage of the authenticated app.
 *
 * A route the run declares signed-out (`signedOut: true`, from A11Y_APP_SIGNED_OUT_<SLUG>) is the
 * exception, and only that route: its sign-in screen is the screen under audit, so rendering the
 * login form there is the expected result rather than a gate. The declaration is per route and
 * visible in the run output, so a protected route cannot inherit it by accident. `/login` stays
 * signed-out by default, which is what every run before this one relied on.
 *
 * A public page (`publicPage: true`, from A11Y_APP_PUBLIC_<SLUG>) needs no account at all, such as
 * the offer a client opens from a private link. It is audited signed out too, and there the login
 * form is the failure: it would mean the client is being asked to sign in.
 */
export function appRouteRenderFailure({
  status,
  requestedUrl,
  expectedPath,
  finalUrl,
  mainCount,
  hasLoginForm,
  hasLoading,
  bodyText = '',
  signedOut = false,
  publicPage = false,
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
  if (publicPage && hasLoginForm) return 'declared public page rendered the login form';
  const isExplicitLoginRoute = !publicPage && (signedOut || (expectedPath && final.pathname.replace(/\/$/, '') === '/login'));
  if (isExplicitLoginRoute && !hasLoginForm) {
    return 'declared sign-in route did not render its login form';
  }
  if (hasLoginForm && !isExplicitLoginRoute) {
    return 'rendered the signed-out login form instead of the authenticated app route';
  }
  if (hasLoading) return 'still rendered a loading state; route content did not settle';
  // One main landmark per page. `document.querySelector('main')` answered "is there at least one",
  // which a page with two mains passes, so a page that nested a second main inside the shell's main
  // was counted as rendered and as compliant. The count is what the page has to answer.
  if (!Number.isInteger(mainCount) || mainCount < 1) {
    return 'did not render a main landmark for the requested app route';
  }
  if (mainCount > 1) {
    return `rendered ${mainCount} main landmarks for one route; a page has exactly one main`;
  }

  const normalizedBody = String(bodyText).replace(/\s+/g, ' ').trim();
  if (/application error: a client-side exception|internal server error/i.test(normalizedBody)) {
    return 'rendered an application error instead of the requested app route';
  }
  return null;
}
