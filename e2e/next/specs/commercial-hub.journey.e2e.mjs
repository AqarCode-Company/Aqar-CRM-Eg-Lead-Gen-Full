/**
 * Next.js runtime journey for apps/commercial-hub:
 *   signed out /websites -> sign in -> commercial websites landing renders in Arabic RTL.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('commercial-hub');
test.use({ baseURL: APP.origin });

test.describe('commercial-hub websites journey', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('requires sign-in and renders the websites delivery workflow in Arabic RTL', async ({ page }) => {
    await page.goto('/websites');
    await expect(page.locator('input[type=email]')).toBeVisible();

    await signIn(page, APP);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('main')).toBeVisible();
    await settle(page);

    await expect(page.locator('input[type=email]')).toHaveCount(0);
  });
});
