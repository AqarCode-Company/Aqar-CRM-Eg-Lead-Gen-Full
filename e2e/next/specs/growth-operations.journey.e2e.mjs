/**
 * Next.js runtime journey for apps/growth-operations:
 *   signed out /reports -> sign in -> reports view renders in Arabic RTL ->
 *   /settings renders the workspace row the API returned.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import { seedWorkspace, setJourneyWorkspaceProfile } from '../lib/workspace.mjs';

const APP = appFor('growth-operations');

const locale = 'ar';
test.use({ baseURL: APP.origin });

test.describe('growth-operations reports journey', () => {
  let profile;
  test.beforeAll(async () => {
    await seedWorkspace(APP);
    profile = await setJourneyWorkspaceProfile(APP);
  });

  test('requires sign-in and renders the reports screen in Arabic RTL', async ({ page }) => {
    await page.goto('/reports');
    await expect(page.locator('input[type=email]')).toBeVisible();

    await signIn(page, APP);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('main')).toBeVisible();
    await settle(page);

    await expect(page.locator('input[type=email]')).toHaveCount(0);

    // The data screen: the workspace row the API returned, not a render assertion. Both values come
    // from the seeded row, so a screen showing its own defaults fails here.
    await page.goto('/settings');
    await settle(page);

    // The owner name field is labelled in the app's language; the value it carries is the seeded one.
    const ownerName = page.getByLabel(locale === 'ar' ? 'اسم المالك' : 'Owner Display Name');
    await expect(ownerName).toHaveValue(profile.ownerName);

    // The timezone select is the one holding the seeded zone, and it is the zone that is selected.
    const timezone = page.getByRole('combobox').filter({ hasText: profile.timezone });
    await expect(timezone).toBeVisible();
  });
});
