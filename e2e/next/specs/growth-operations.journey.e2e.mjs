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
    // The shell's own landmark, by id: see the note in `crm-sales.journey.e2e.mjs`. A tag locator is
    // strict-mode, and the route-level loading fallback paints a second `<main>` while a streamed
    // navigation is in flight.
    await expect(page.locator('#crm-main')).toBeVisible();
    await settle(page);

    await expect(page.locator('input[type=email]')).toHaveCount(0);

    // The data screen: the workspace row the API returned, not a render assertion. Both values come
    // from the seeded row, so a screen showing its own defaults fails here.
    await page.goto('/settings');
    await settle(page);

    // The owner name field is labelled in the app's language; the value it carries is the seeded one.
    const ownerName = page.getByLabel(locale === 'ar' ? 'اسم المالك' : 'Owner Display Name');
    await expect(ownerName).toHaveValue(profile.ownerName);

    // The timezone control is the shared Select: a button-based combobox, not a native select, so
    // `toHaveValue` does not apply to it. Its trigger renders the label of the option that is
    // selected and nothing else, so pinning the control by its label and asserting the selected
    // label is the selection: a screen that kept its own default renders that other zone's label
    // here and fails. The label is also what proves this is the timezone control and not the
    // language or page-size select beside it.
    const timezone = page.getByRole('combobox', {
      name: locale === 'ar' ? 'المنطقة الزمنية' : 'Default Timezone',
    });
    await expect(timezone).toBeVisible();
    await expect(timezone).toContainText(profile.timezone);
  });
});
