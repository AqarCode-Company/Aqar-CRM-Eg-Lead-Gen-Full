/**
 * Visual regression for the venture-studio ideas screen.
 *
 * The list is where the ideas lifecycle is read, so it is the screen worth holding still: four
 * seeded ideas, four statuses, origins and priorities. The harness pins their timestamps one hour
 * apart so the order the list is rendered in does not depend on the database.
 */
import { expect, test } from '@playwright/test';
import { appFor, SEEDED_IDEA } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('venture-studio');
test.use({ baseURL: APP.origin });

test.describe('ideas list', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('renders the seeded ideas in Arabic RTL at desktop size', async ({ page }) => {
    await page.goto('/ideas');
    await signIn(page, APP);
    await expect(page.getByRole('heading', { name: 'الأفكار' })).toBeVisible();
    await expect(page.locator('.crm-record-item').filter({ hasText: SEEDED_IDEA.title })).toBeVisible();
    await settle(page);

    await expect(page).toHaveScreenshot('ideas-list-ar-desktop.png');
  });

  test('renders the seeded ideas in Arabic RTL at phone size', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ideas');
    await signIn(page, APP);
    await expect(page.getByRole('heading', { name: 'الأفكار' })).toBeVisible();
    await expect(page.locator('.crm-record-item').filter({ hasText: SEEDED_IDEA.title })).toBeVisible();
    await settle(page);

    await expect(page).toHaveScreenshot('ideas-list-ar-phone.png');
  });
});

/**
 * The record's own screen, opened the way a person opens it: from the seeded idea's card in the
 * list, not by a URL with an id typed into it.
 *
 * What this captures is the seeded idea's evaluation tab as the seed leaves it: the score card
 * before anyone has scored it, and the two tabs beside it carrying no badge. The populated states
 * are not captured, because the seed writes no evaluation, no audit entry and no attachment for an
 * idea; a baseline of a scored evaluation needs the seed to score one first, and capturing an
 * invented state would hold still something no run produces.
 */
test.describe('idea detail', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('renders the seeded idea at desktop size', async ({ page }) => {
    await page.goto('/ideas');
    await signIn(page, APP);
    const seeded = page.locator('.crm-record-item').filter({ hasText: SEEDED_IDEA.title });
    await expect(seeded).toBeVisible();
    // The card's link to the record, by the words the card carries: ideas.detail.open.
    await seeded.getByRole('link', { name: SEEDED_IDEA.title }).click();
    await expect(page.getByRole('heading', { name: SEEDED_IDEA.title })).toBeVisible();
    await settle(page);

    await expect(page).toHaveScreenshot('ideas-detail-ar-desktop.png');
  });
});
