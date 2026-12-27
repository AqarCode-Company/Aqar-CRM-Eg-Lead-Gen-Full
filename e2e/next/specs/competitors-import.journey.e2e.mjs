/**
 * The import centre, end to end: paste a table -> check the mapping and the preview -> commit ->
 * read the rows out of PostgreSQL -> see them in the directory.
 *
 * The preview promises what will be created and what will be refused, so the row with no name is part
 * of the paste: it has to be refused, and the two named rows have to be the only ones that land.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import { findCompetitorByDisplayName, seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('market-research');
test.use({ baseURL: APP.origin });

const TABLE = [
  ['المنافس', 'النوع', 'المدينة', 'السعر'],
  ['وكالة استيراد أولى', 'وكالة', 'أسوان', '12000'],
  ['وكالة استيراد تانية', 'وكالة', 'الأقصر', 'غير معلن'],
  ['', 'وكالة', 'سوهاج', '5000'],
]
  .map((row) => row.join('\t'))
  .join('\n');

test.describe('market-research competitor import', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('imports a pasted table, and only the named rows are in PostgreSQL', async ({ page }) => {
    await page.goto('/competitors/import');
    await signIn(page, APP);
    await page.goto('/competitors/import');
    await settle(page);

    await page.getByPlaceholder('انسخ الصفوف من الجدول والصقها هنا').fill(TABLE);
    await page.getByRole('button', { name: 'استخدام الجدول الملصوق' }).click();
    await page.getByRole('button', { name: 'تحليل الصفوف' }).click();

    // Nothing is written before the owner confirms what the preview shows.
    await expect(page.getByText('معاينة قبل الاستيراد')).toBeVisible();
    await expect(page.getByRole('cell', { name: 'وكالة استيراد أولى' })).toBeVisible();
    expect(await findCompetitorByDisplayName(APP, 'وكالة استيراد أولى')).toBeNull();

    await page.getByRole('button', { name: 'اعتماد الاستيراد' }).click();
    await expect(page.getByText(/منافسون جدد: 2/)).toBeVisible({ timeout: 60_000 });

    const first = await findCompetitorByDisplayName(APP, 'وكالة استيراد أولى');
    expect(first, 'the first imported competitor is not in the database').not.toBeNull();
    expect(first.workspace_id).toBe(APP.workspaceId);
    expect(first.city).toBe('أسوان');
    expect(await findCompetitorByDisplayName(APP, 'وكالة استيراد تانية')).not.toBeNull();

    await page.goto('/competitors');
    await expect(page.getByRole('button', { name: 'وكالة استيراد أولى' })).toBeVisible();
    await expect(page.getByText('سوهاج')).toHaveCount(0);
  });
});
