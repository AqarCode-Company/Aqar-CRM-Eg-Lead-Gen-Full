/**
 * Visual regression for the market-research directory and one competitor record.
 *
 * Every test here starts from the same seeded workspace, signs in the same way, and waits for the
 * page to stop moving before it captures. What makes the images comparable is written down in
 * README.md: a fixed viewport, a fixed pixel ratio, a fixed locale and timezone, animations off,
 * self-hosted fonts loaded, and data whose timestamps the harness pins.
 */
import { expect, test } from '@playwright/test';
import { appFor, SEEDED_COMPETITOR } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('market-research');
test.use({ baseURL: APP.origin });

test.describe('competitor directory', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('renders the seeded directory in Arabic RTL at desktop size', async ({ page }) => {
    await page.goto('/competitors');
    await signIn(page, APP);
    await expect(page.getByRole('button', { name: SEEDED_COMPETITOR.displayName })).toBeVisible();
    await settle(page);

    await expect(page).toHaveScreenshot('competitors-directory-ar-desktop.png');
  });

  test('renders the seeded directory in Arabic RTL at phone size', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/competitors');
    await signIn(page, APP);
    await expect(page.getByRole('button', { name: SEEDED_COMPETITOR.displayName })).toBeVisible();
    await settle(page);

    await expect(page).toHaveScreenshot('competitors-directory-ar-phone.png');
  });
});

test.describe('competitor record', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('renders a seeded competitor record in Arabic RTL at desktop size', async ({ page }) => {
    await page.goto('/competitors');
    await signIn(page, APP);
    await page.getByRole('button', { name: SEEDED_COMPETITOR.displayName }).click();
    await expect(page.getByRole('heading', { name: SEEDED_COMPETITOR.displayName })).toBeVisible();
    await settle(page);

    await expect(page).toHaveScreenshot('competitor-detail-ar-desktop.png');
  });
});
