/**
 * Matching: paste a work post -> it is scored -> accept it into the shortlist -> the choice is
 * stored and survives a reload -> remove it. The dialog is worked from the keyboard.
 */
import { expect, test } from '@playwright/test';
import { APP, WORKSPACE, openScreen, resetWorkspace, sql } from '../lib/growth.mjs';

const TITLE = 'مطلوب مطور لموقع فندق';
const stored = () => sql('select title, status from crm.work_posts where workspace_id = $1', [WORKSPACE]);

test.use({ baseURL: APP.origin });

test.describe('growth-operations matching journey', () => {
  test.beforeAll(() => resetWorkspace('work_posts'));

  test('accepts one match and finds it stored', async ({ page }) => {
    await openScreen(page, '/matching');
    const open = page.getByRole('button', { name: 'الصق بوست' }).first();
    await open.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('العنوان').fill(TITLE);
    await dialog.getByLabel('نص البوست').fill('محتاجين مطور React و TypeScript يعمل موقع حجوزات لفندق في الغردقة، والميزانية واضحة.');
    await dialog.getByLabel('لينك البوست (اختياري)').focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);

    const post = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: TITLE }) });
    await expect(post).toBeVisible();
    expect(await stored()).toEqual([{ title: TITLE, status: 'new' }]);

    await post.getByRole('button', { name: 'ضيف للقائمة القصيرة' }).click();
    await expect(post.getByRole('button', { name: 'شيله من القائمة' })).toBeVisible();
    expect(await stored()).toEqual([{ title: TITLE, status: 'shortlisted' }]);

    await page.reload();
    await expect(post.getByRole('button', { name: 'شيله من القائمة' })).toBeVisible();

    await post.locator('button').last().click();
    await page.getByRole('dialog').getByRole('button', { name: 'حذف البوست' }).click();
    await expect(post).toHaveCount(0);
    expect(await stored()).toEqual([]);
  });
});
