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
    await expect(page.locator('.crm-panel').filter({ hasText: SEEDED_IDEA.title })).toBeVisible();
    await settle(page);
    console.log('[debug]', JSON.stringify(await page.evaluate(() => {
      const header = document.querySelector('header.crm-page-header');
      const actions = header && header.querySelector('.crm-page-actions');
      const button = actions && actions.querySelector('button');
      const box = (el) => {
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return { x: Math.round(rect.x), w: Math.round(rect.width), h: Math.round(rect.height), ws: style.whiteSpace, flex: style.flex, minW: style.minWidth, display: style.display };
      };
      return { html: header ? header.outerHTML.slice(0, 900) : null, header: box(header), actions: box(actions), button: box(button), text: button ? button.textContent : null };
    })));

    await expect(page).toHaveScreenshot('ideas-list-ar-desktop.png');
  });

  test('renders the seeded ideas in Arabic RTL at phone size', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ideas');
    await signIn(page, APP);
    await expect(page.getByRole('heading', { name: 'الأفكار' })).toBeVisible();
    await expect(page.locator('.crm-panel').filter({ hasText: SEEDED_IDEA.title })).toBeVisible();
    await settle(page);

    await expect(page).toHaveScreenshot('ideas-list-ar-phone.png');
  });
});
