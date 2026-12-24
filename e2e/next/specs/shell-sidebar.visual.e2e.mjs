/**
 * Visual regression for the shell sidebar.
 *
 * The sidebar became seven titled sections, one per application, each collapsible. That is a
 * structural change to the chrome every screen sits inside, and it had no baseline: the only
 * images held were two app screens, so a sidebar that lost its sections, its chevrons or its
 * disabled rows would have gone out with every gate green.
 *
 * Two images, because they prove different things: the default state, which is what a reader sees
 * first and where six of the seven applications are collapsed and their routes are disabled rows;
 * and one section opened, which is the only way to see that the disclosure renders its routes at
 * all. The current application's section is open by default, so the second image opens a
 * different one.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('crm-sales');
test.use({ baseURL: APP.origin });

test.describe('shell sidebar', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('renders the seven application sections in Arabic RTL at desktop size', async ({ page }) => {
    await page.goto('/');
    await signIn(page, APP);
    // The sidebar is the subject, so the sidebar is the image. A full-page screenshot would put the
    // dashboard in it, and the dashboard carries seeded counts and a chart that move for reasons
    // that have nothing to do with the navigation.
    const sidebar = page.locator('aside.crm-shell-sidebar');
    await expect(sidebar).toBeVisible();
    await settle(page);

    await expect(sidebar).toHaveScreenshot('shell-sidebar-ar-desktop.png');
  });

  test('opens a collapsed section without leaving the page', async ({ page }) => {
    await page.goto('/');
    await signIn(page, APP);
    await settle(page);

    // The chevron is its own control beside the title link, so opening a section cannot navigate.
    // Its name says what the click will do, which means the name changes once it is open: a locator
    // built from the name matches a different button after the click and reads back "false". The
    // control is held by the id it controls instead, which does not move.
    const expand = page.getByRole('button', { name: /توسيع القسم$/ }).first();
    const controls = await expand.getAttribute('aria-controls');
    expect(controls).toBeTruthy();
    await expand.click();
    await expect(page.locator(`[aria-controls="${controls}"]`)).toHaveAttribute('aria-expanded', 'true');
    await settle(page);

    await expect(page.locator('aside.crm-shell-sidebar')).toHaveScreenshot('shell-sidebar-ar-desktop-expanded.png');
  });
});
