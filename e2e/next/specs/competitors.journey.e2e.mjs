/**
 * One real journey, end to end, in the market-research app on the Next.js runtime.
 *
 *   sign in through the login form -> read the seeded directory -> add a competitor through the
 *   dialog -> land on its detail route -> find the row in PostgreSQL -> see it in the directory.
 *
 * The database step is the point. A test that stops at "the detail page shows the new name" proves
 * the screen re-rendered, not that the write landed: the API can reject it, the proxy can drop it,
 * and the optimistic navigation still looks right. This reads the row out of the database the API
 * writes to, and then checks that the list the user goes back to agrees with it.
 */
import { expect, test } from '@playwright/test';
import { appFor, JOURNEY_COMPETITOR, SEEDED_COMPETITOR } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import { findCompetitorByDisplayName, seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('market-research');
test.use({ baseURL: APP.origin });

test.describe('market-research competitor journey', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('signs in, adds a competitor, and the row is in PostgreSQL', async ({ page }) => {
    // 1. Signed out, the route shows the sign-in form - not an empty directory.
    await page.goto('/competitors');
    await expect(page.locator('input[type=email]')).toBeVisible();

    // 2. Sign in through the form the product shows.
    await signIn(page, APP);

    // 3. The seeded workspace is on screen: a read through the Next runtime and the real API.
    await expect(page.getByRole('button', { name: SEEDED_COMPETITOR.displayName })).toBeVisible();

    // 4. Add a competitor through the dialog.
    await page.getByRole('button', { name: 'إضافة منافس' }).click();
    // Addressed the way the form names its own fields: `FormField` puts the visible label on the
    // wrapper, and a label match alone resolves to more than one node inside the dialog.
    await page.locator('[data-field-label="الاسم بالعربية"] input').fill(JOURNEY_COMPETITOR.nameAr);
    await page.locator('[data-field-label="المدينة"] input').fill(JOURNEY_COMPETITOR.city);
    await page.getByRole('button', { name: 'حفظ' }).click();

    // 5. The dialog commits and the app opens the record it created.
    await expect(page).toHaveURL(/\/competitors\/[0-9a-f-]{36}$/, { timeout: 60_000 });
    const createdId = new URL(page.url()).pathname.split('/').pop();
    await expect(page.getByRole('heading', { name: JOURNEY_COMPETITOR.nameAr })).toBeVisible();
    await settle(page);

    // 6. The row is in PostgreSQL, in this app's workspace, under the id the browser navigated to.
    const row = await findCompetitorByDisplayName(APP, JOURNEY_COMPETITOR.nameAr);
    expect(row, `crm.competitors holds no row named "${JOURNEY_COMPETITOR.nameAr}"`).not.toBeNull();
    expect(row.id).toBe(createdId);
    expect(row.workspace_id).toBe(APP.workspaceId);
    expect(row.city).toBe(JOURNEY_COMPETITOR.city);
    expect(row.status).toBe('active');

    // 7. The directory the user goes back to shows the row the database holds.
    await page.goto('/competitors');
    await expect(page.getByRole('button', { name: JOURNEY_COMPETITOR.nameAr })).toBeVisible();
  });
});
