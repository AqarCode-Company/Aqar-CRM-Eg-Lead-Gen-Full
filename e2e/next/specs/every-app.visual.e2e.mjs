/**
 * One screen of every application, held still in both languages.
 *
 * Ideas and competitors keep their own Arabic baselines, at two sizes. These add the English half
 * for them, and both halves for the five applications that had no image at all, so a change to the
 * shared shell or tokens that breaks one direction in one application is a reviewed image.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn, settle, waitForShell } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const SCREENS = [
  ['market-research', '/competitors', ['en']],
  ['venture-studio', '/ideas', ['en']],
  ['commercial-hub', '/websites', ['ar', 'en']],
  ['solution-studio', '/solutions', ['ar', 'en']],
  ['crm-sales', '/companies', ['ar', 'en']],
  ['delivery-success', '/projects', ['ar', 'en']],
  ['growth-operations', '/settings', ['ar', 'en']],
];

for (const [name, path, locales] of SCREENS) {
  const app = appFor(name);
  for (const locale of locales) {
    test(`${name} ${path} in ${locale}`, async ({ page, context }) => {
      await seedWorkspace(app);
      await context.addCookies([{ name: 'locale', value: locale, url: app.origin }]);
      await page.goto(`${app.origin}${path}`);
      await signIn(page, app);
      await page.goto(`${app.origin}${path}`);
      await waitForShell(page);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await settle(page);
      // An empty list has no level-one row to wait for, so the skeleton leaving is the signal.
      await expect(page.locator('#crm-main [aria-busy="true"]')).toHaveCount(0);

      await expect(page).toHaveScreenshot(`${name}-${locale}-desktop.png`);
    });
  }
}
