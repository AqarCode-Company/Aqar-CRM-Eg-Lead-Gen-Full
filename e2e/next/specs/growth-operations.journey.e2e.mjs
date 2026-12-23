/**
 * Next.js runtime journey for apps/growth-operations:
 *   signed out /reports -> sign in -> reports view renders in Arabic RTL.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('growth-operations');
test.use({ baseURL: APP.origin });

test.describe('growth-operations reports journey', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('requires sign-in and renders the reports screen in Arabic RTL', async ({ page }) => {
    await page.goto('/reports');
    await expect(page.locator('input[type=email]')).toBeVisible();

    await signIn(page, APP);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('main')).toBeVisible();
    await settle(page);

    await expect(page.locator('input[type=email]')).toHaveCount(0);
  });
});
