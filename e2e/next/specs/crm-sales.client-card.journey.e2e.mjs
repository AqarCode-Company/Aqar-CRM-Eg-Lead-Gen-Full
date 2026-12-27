/** The summary behind a client's name: hover it, read it, and follow it to the full record. */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { OTHER_HOTEL, companyIdByName, openSignedIn } from '../lib/crm-sales.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('crm-sales');
test.use({ baseURL: APP.origin });

test('hovering a client shows a summary that leads to the full record', async ({ page }) => {
  await seedWorkspace(APP);
  const companyId = await companyIdByName(APP, OTHER_HOTEL);
  await openSignedIn(page, APP, '/contacts');
  await page.locator('#crm-main').getByRole('button', { name: OTHER_HOTEL }).first().hover();
  const card = page.getByRole('dialog', { name: `ملخص ${OTHER_HOTEL}` });
  await expect(card.getByText('السوق', { exact: true })).toBeVisible();
  await expect(card.getByText('آخر تواصل')).toBeVisible();
  await card.getByRole('link', { name: 'افتح بيانات العميل' }).click();
  await expect(page).toHaveURL(new RegExp(`/companies/${companyId}`));
  await expect(card).toHaveCount(0);
});
