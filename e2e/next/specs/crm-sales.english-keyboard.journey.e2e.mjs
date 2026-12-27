/**
 * The sales screens in English, left to right, and driven without a mouse.
 */
import { expect, test } from '@playwright/test';
import { companyIdByName, HOTEL, openSignedIn, query } from '../lib/crm-sales.mjs';
import { appFor } from '../lib/config.mjs';
import { settle } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('crm-sales');
const DEAL = 'إدارة سوشيال ميديا';
test.use({ baseURL: APP.origin });

const SCREENS = [
  ['/prospects', 'Prospects'],
  ['/contacts', 'Contacts'],
  ['/opportunities', 'Sales Opportunities'],
  ['/activities', 'Activities & Follow-Ups'],
  ['/follow-ups', 'Follow-Up Queue'],
];

test.describe('crm-sales in English and by keyboard', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });
  test.beforeEach(async ({ context }) => {
    await context.addCookies([{ name: 'locale', value: 'en', url: APP.origin }]);
  });

  test('renders every sales screen left to right without running off the page', async ({ page }) => {
    await openSignedIn(page, APP, SCREENS[0][0]);
    for (const [path, heading] of SCREENS) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
      await settle(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    }
  });

  test('moves a deal and leaves a dialog with the keyboard alone', async ({ page }) => {
    await openSignedIn(page, APP, '/opportunities');
    const stage = page.getByRole('combobox', { name: `Opportunity stage — ${DEAL}` });
    await expect(stage).toHaveText('Contacted');
    await stage.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('option', { name: 'Contacted', exact: true })).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect
      .poll(async () => {
        const [row] = await query('select stage_code from crm.opportunities where workspace_id = $1 and title = $2', [
          APP.workspaceId,
          DEAL,
        ]);
        return row.stage_code;
      })
      .toBe('qualified');

    await page.goto(`/companies/${await companyIdByName(APP, HOTEL)}`);
    const contacts = page.getByRole('tab', { name: /Contacts/ });
    await contacts.focus();
    await page.keyboard.press('Enter');
    const add = page.getByRole('button', { name: 'Add Contact' });
    await add.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('[role=dialog]'))))
      .toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(add).toBeFocused();
  });
});
