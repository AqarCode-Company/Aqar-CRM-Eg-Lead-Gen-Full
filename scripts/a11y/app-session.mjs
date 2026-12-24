/**
 * Giving the audit a real session on an application's own origin.
 *
 * The audit signs into the legacy app through the form it shows (`signInThroughTheForm` in
 * audit.mjs). The extracted apps were audited signed out, and signing in on :3000 could never have
 * changed that: a browser session belongs to an origin, so the legacy session never reached :3104,
 * :3200, :3500 or :3700, and every protected route there rendered the sign-in screen that the audit
 * then counted as the app.
 *
 * The mechanism is the one the Next.js journey harness already uses (`e2e/next/lib/session.mjs`):
 * type the rig account into the app's own sign-in form and submit it. Not a token planted in
 * storage, for the reason that file gives - a planted session skips the login screen, the provider
 * call and the workspace the API derives from the token, and those are the three things most likely
 * to break.
 */

const EMAIL_FIELD = 'input[type=email]';
const PASSWORD_FIELD = 'input[type=password]';
const SUBMIT = 'form button[type=submit]';

/**
 * Sign in on one app origin, through the form that app shows.
 *
 * Only a definite rejection is a verdict here. An app can accept the credentials and leave the form
 * on screen - its sign-in route does not have to redirect - so a form that stays is not evidence
 * either way. What the caller does next is the proof: every route behind the sign-in screen is
 * opened and has to render the app rather than the sign-in form, and a session that was never
 * established fails there, by route, with that reason.
 *
 * @param {import('puppeteer-core').Page} page a page on any origin; the app's own sign-in route is opened on it
 * @param {{ baseUrl: string, loginPath: string, email: string, password: string, timeout?: number }} input
 * @returns {Promise<string|null>} null once the credentials were submitted, or the reason the app refused them
 */
export async function signInToApp(page, { baseUrl, loginPath, email, password, timeout = 60_000 }) {
  const loginUrl = new URL(loginPath, baseUrl).toString();
  await page.goto(loginUrl, { waitUntil: 'networkidle2' });

  const seconds = Math.round(timeout / 1000);
  try {
    await page.waitForSelector(EMAIL_FIELD, { visible: true, timeout });
  } catch {
    return `no sign-in form at ${loginUrl}: no visible email field within ${seconds}s`;
  }

  const startedPath = await page.evaluate(() => location.pathname);
  await page.type(EMAIL_FIELD, email);
  await page.type(PASSWORD_FIELD, password);
  await page.click(SUBMIT);

  // Give the provider call, the form and the route time to settle, then read the one outcome that
  // is unambiguous: an error the app renders for a refused sign-in.
  await page
    .waitForFunction(
      ({ selector, path }) =>
        !document.querySelector(selector) || location.pathname !== path || Boolean(document.querySelector('[role="alert"]')),
      { timeout: Math.min(timeout, 20_000) },
      { selector: EMAIL_FIELD, path: startedPath },
    )
    .catch(() => {});

  const alert = await page.$eval('[role="alert"]', (element) => (element.textContent ?? '').trim()).catch(() => '');
  if (alert) return `the app refused the sign-in: ${alert} (${page.url()})`;
  return null;
}
