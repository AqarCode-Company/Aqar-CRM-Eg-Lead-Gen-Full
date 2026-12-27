/**
 * One sign-in for the seven applications.
 *
 * The person signs in once on the product's address and opens a screen of every other application
 * there. Each has to render its own screen with no sign-in form, and signing out in one has to sign
 * the others out.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn, waitForShell } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const CRM = appFor('crm-sales');
const HOMES = ['/competitors', '/venture-studio', '/solution-studio', '/commercial-hub', '/delivery-success', '/growth-operations'];

test.use({ baseURL: CRM.origin });
test.beforeAll(async () => seedWorkspace(CRM));

test('signing in once opens every application, and signing out closes them all', async ({ page }) => {
  await page.goto('/');
  await signIn(page, CRM);
  await waitForShell(page);

  for (const path of HOMES) {
    const refused = [];
    const listen = (response) => response.status() >= 400 && refused.push(`${response.status()} ${response.url()}`);
    page.on('response', listen);
    await page.goto(path);
    await waitForShell(page);
    expect(new URL(page.url()).origin).toBe(CRM.origin);
    await expect(page.locator('#crm-main h1').first()).toBeVisible();
    await expect(page.locator('input[type=password]')).toHaveCount(0);
    page.off('response', listen);
    expect(refused, path).toEqual([]);
  }

  await page.locator('[data-shell-control="sign-out"]').click();
  await expect(page.locator('input[type=password]')).toBeVisible();
  await page.goto('/competitors');
  await expect(page.locator('input[type=password]')).toBeVisible();
});
