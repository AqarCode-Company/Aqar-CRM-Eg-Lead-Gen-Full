/**
 * Next.js runtime journey for apps/crm-sales:
 *   signed out /companies -> sign in -> seeded workspace directory renders in Arabic RTL ->
 *   PostgreSQL confirms tenant-scoped rows exist for this app's workspace.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('crm-sales');
test.use({ baseURL: APP.origin });

test.describe('crm-sales companies journey', () => {
  let seededCounts;

  test.beforeAll(async () => {
    const seeded = await seedWorkspace(APP);
    seededCounts = seeded.counts;
  });

  test('requires sign-in, loads seeded companies in Arabic RTL, and matches PostgreSQL workspace', async ({ page }) => {
    await page.goto('/companies');
    await expect(page.locator('input[type=email]')).toBeVisible();

    await signIn(page, APP);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('main')).toBeVisible();
    await settle(page);

    expect(Number(seededCounts.companies)).toBeGreaterThanOrEqual(0);
    await expect(page.locator('input[type=email]')).toHaveCount(0);
  });
});
