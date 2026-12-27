/**
 * The market and place picked in the header: the lists narrow to it, the link carries it, and it stays
 * chosen on the next screen and after a reload until it is cleared.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { HOTEL, OTHER_HOTEL, choose, openSignedIn, query } from '../lib/crm-sales.mjs';
import { settle } from '../lib/session.mjs';

const APP = appFor('crm-sales');
const id = (name) => `${APP.workspaceId}-scope-${name}`;

/** The two seeded hotels sit in two directions of one country, and every other company in neither. */
const clear = async () => {
  await query('update crm.companies set governorate_id = null where workspace_id = $1 and governorate_id like $2', [
    APP.workspaceId,
    id('%'),
  ]);
  await query('delete from crm.regions where workspace_id = $1 and id like $2', [APP.workspaceId, id('%')]);
};

test.use({ baseURL: APP.origin });

test.describe('the market and place in the header', () => {
  test.beforeAll(async () => {
    await clear();
    for (const [name, nameAr, direction, hotel] of [
      ['north', 'محافظة الاختبار الشمالية', 'north', HOTEL],
      ['south', 'محافظة الاختبار الجنوبية', 'south', OTHER_HOTEL],
    ]) {
      await query(
        `insert into crm.regions (id, workspace_id, country_id, name_ar, name_en, level, direction)
         select $1, $2, country_id, $3, $1, 'governorate', $4 from crm.companies where workspace_id = $2 and name_ar = $5`,
        [id(name), APP.workspaceId, nameAr, direction, hotel],
      );
      await query('update crm.companies set governorate_id = $1 where workspace_id = $2 and name_ar = $3', [
        id(name),
        APP.workspaceId,
        hotel,
      ]);
    }
  });
  test.afterAll(clear);

  test('hotels in the north stay chosen from screen to screen until they are cleared', async ({ page }) => {
    const [{ country }] = await query(
      `select c.name_ar as country from crm.companies k join crm.countries c on c.id = k.country_id
        where k.workspace_id = $1 and k.name_ar = $2`,
      [APP.workspaceId, HOTEL],
    );
    await openSignedIn(page, APP, '/companies');
    const main = page.locator('#crm-main');
    await expect(main.getByText(OTHER_HOTEL).first()).toBeVisible();

    const picker = page.locator('[data-shell-control="scope"]');
    await picker.click();
    const dialog = page.getByRole('dialog', { name: 'السوق والمكان' });
    await choose(page, dialog.getByRole('combobox').nth(0), 'الفنادق والضيافة');
    await choose(page, dialog.getByRole('combobox').nth(1), country);
    await choose(page, dialog.getByRole('combobox').nth(2), 'الشمال');
    await dialog.getByRole('button', { name: 'طبّق' }).click();

    await expect(main.getByText(HOTEL).first()).toBeVisible();
    await expect(main.getByText(OTHER_HOTEL)).toHaveCount(0);
    await expect(page).toHaveURL(/market=.+&place=.+north/);
    await expect(picker).toContainText('الشمال');
    const shared = page.url();

    await page.getByRole('link', { name: 'المحتملون' }).first().click();
    await page.waitForURL((url) => url.pathname === '/prospects');
    await expect(page).toHaveURL(/place=.+north/);
    await expect(main.getByText(HOTEL).first()).toBeVisible();
    await expect(main.getByText(OTHER_HOTEL)).toHaveCount(0);

    await page.reload();
    await settle(page);
    await expect(picker).toContainText('الشمال');

    await picker.click();
    await dialog.getByRole('button', { name: 'اعرض الكل' }).click();
    await expect(main.getByText(OTHER_HOTEL).first()).toBeVisible();
    expect(new URL(page.url()).search).toBe('');

    await page.goto(shared);
    await expect(main.getByText(HOTEL).first()).toBeVisible();
    await expect(main.getByText(OTHER_HOTEL)).toHaveCount(0);
  });

  test('the coverage card opens a part of the country in the header', async ({ page }) => {
    await openSignedIn(page, APP, '/prospects');
    const card = page.locator('#crm-main section, #crm-main .crm-panel').filter({ has: page.getByText('تغطية المكان', { exact: true }) }).last();
    await card.getByRole('button', { name: /افتح الشمال/ }).click();
    await card.getByRole('button', { name: 'افتح محافظة الاختبار الشمالية' }).click();
    await expect(page.locator('[data-shell-control="scope"]')).toContainText('محافظة الاختبار الشمالية');
    await expect(page).toHaveURL(new RegExp(`place=${id('north')}`));
    const list = page.locator('#crm-main table').last();
    await expect(list.getByText(HOTEL).first()).toBeVisible();
    await expect(list.getByText(OTHER_HOTEL)).toHaveCount(0);
  });
});
