/**
 * Signing in the way a person does: the form the product shows, not a token planted in storage.
 *
 * A session injected straight into the browser would skip the login screen, the provider call and
 * the workspace the API derives from the token - the three things most likely to break, and the
 * reason a browser journey is worth its minutes.
 */
import { expect } from '@playwright/test';
import { OWNER } from './config.mjs';

export async function signIn(page, app) {
  const email = page.locator('input[type=email]');
  await email.waitFor({ state: 'visible', timeout: 60_000 });
  await email.fill(app.email);
  await page.locator('input[type=password]').fill(OWNER.password);
  await page.locator('button[type=submit]').click();
  // Signed in once the app has left the sign-in screen: the form is gone and the business route is
  // rendering. The caller asserts the content it came for.
  await email.waitFor({ state: 'detached', timeout: 60_000 });
}

/**
 * Wait until the page has stopped moving: no requests in flight, and the self-hosted fonts are
 * loaded. A screenshot taken before the webfont arrives is a screenshot of the fallback face.
 */
export async function settle(page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}

/**
 * Wait for the shell's landmark, `#crm-main`, to be on screen once.
 *
 * While React reveals a streamed route, the server's copy of the shell is still in the document,
 * hidden, next to the live one, so the id matches twice for a moment. `toBeVisible` is strict and
 * fails on that at once; `toHaveCount` waits it out, and still fails if a second copy stays.
 */
export async function waitForShell(page) {
  await expect(page.locator('#crm-main:visible')).toHaveCount(1);
  await expect(page.locator('#crm-main')).toHaveCount(1);
}
