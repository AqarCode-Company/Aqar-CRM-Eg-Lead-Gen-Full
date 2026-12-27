/**
 * Imports: a small CSV with a new company, one the workspace already has, and a row with no name ->
 * the duplicate check says which is which -> import -> undo -> the new company is gone, its contact
 * with it, and the updated one is back as it was.
 */
import { expect, test } from '@playwright/test';
import { SEEDED_COMPANY } from '../lib/config.mjs';
import { APP, WORKSPACE, choose, openScreen, resetWorkspace, sql } from '../lib/growth.mjs';

const NEW_COMPANY = 'فندق اختبار الاستيراد';
const CSV = [
  'الاسم,التليفون,موبايل / واتساب,المنطقة,عدد الغرف,التقييم (Google),عدد المراجعات',
  `${NEW_COMPANY},0223900399,01062449499,المعادي,24,4.6,120`,
  `${SEEDED_COMPANY.nameAr},0223900398,,الزمالك,77,,`,
  ',0223900397,,الزمالك,,,',
].join('\n');

const COMPANY_FIELDS = 'id, phone, room_count, region_label, governorate_id, city_id, area_id, is_deleted';
const companyRow = async (name) =>
  (await sql(`select ${COMPANY_FIELDS} from crm.companies where workspace_id = $1 and name_ar = $2`, [WORKSPACE, name]))[0];

test.use({ baseURL: APP.origin });

test.describe('growth-operations imports journey', () => {
  test.beforeAll(() => resetWorkspace('import_rows', 'import_batches'));

  test('imports a CSV, then undoes it completely', async ({ page }) => {
    const before = await companyRow(SEEDED_COMPANY.nameAr);
    await openScreen(page, '/imports');

    await page.locator('input[type=file]').setInputFiles({ name: 'journey.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
    await expect(page.getByText('journey.csv · 3')).toBeVisible();
    await expect(page.getByRole('cell', { name: NEW_COMPANY })).toBeVisible();
    await page.getByRole('button', { name: 'التالي' }).click();
    await page.getByRole('button', { name: 'تشغيل فحص التكرار والتحقق' }).click();

    // The findings are in the reader's language, not the codes the analysis stores.
    const rowOf = (name) => page.getByRole('row').filter({ hasText: name });
    await expect(rowOf(NEW_COMPANY)).toContainText('جديد');
    await expect(rowOf('اسم الشركة ناقص')).toContainText('غير صالح');
    const duplicate = rowOf(SEEDED_COMPANY.nameAr);
    await expect(duplicate).toContainText('مكرر');
    await choose(page, duplicate.getByRole('combobox'), 'تحديث السجل الموجود');
    await page.getByRole('button', { name: 'تنفيذ الاستيراد' }).click();
    await expect(page.getByRole('heading', { name: 'journey.csv · مكتمل' })).toBeVisible();

    const created = await companyRow(NEW_COMPANY);
    expect(created).toMatchObject({ is_deleted: false, room_count: 24 });
    expect((await companyRow(SEEDED_COMPANY.nameAr)).room_count).toBe(77);
    const contacts = () => sql('select is_deleted from crm.contacts where workspace_id = $1 and company_id = $2', [WORKSPACE, created.id]);
    expect(await contacts()).toEqual([{ is_deleted: false }]);

    await page.getByRole('button', { name: 'تراجع عن هذا الاستيراد' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'تأكيد' }).click();
    await expect(page.getByText('تم التراجع: أرشفة 1 واستعادة 1')).toBeVisible();
    await expect(page.getByRole('button', { name: 'تراجع عن هذا الاستيراد' })).toHaveCount(0);

    expect((await companyRow(NEW_COMPANY)).is_deleted).toBe(true);
    expect(await contacts()).toEqual([{ is_deleted: true }]);
    expect(await companyRow(SEEDED_COMPANY.nameAr)).toEqual(before);
    expect(await sql('select status from crm.import_batches where workspace_id = $1', [WORKSPACE])).toEqual([{ status: 'undone' }]);
  });

  test('says an import failed, and lets what it saved be undone', async ({ page }) => {
    await openScreen(page, '/imports');
    await page.locator('input[type=file]').setInputFiles({ name: 'broken.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
    await page.getByRole('button', { name: 'التالي' }).click();
    await page.getByRole('button', { name: 'تشغيل فحص التكرار والتحقق' }).click();
    await expect(page.getByRole('button', { name: 'تنفيذ الاستيراد' })).toBeVisible();

    // The write that carries the companies is refused once; the rest reaches the API.
    await page.route('**/api/db/write', async (route) => {
      if (route.request().postData()?.includes(NEW_COMPANY)) await route.fulfill({ status: 500, json: { error: 'refused by the journey' } });
      else await route.continue();
    });
    await page.getByRole('button', { name: 'تنفيذ الاستيراد' }).click();

    await expect(page.getByRole('heading', { name: 'الاستيراد وقف قبل ما يكمل' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'استيراد جديد' })).toBeVisible();
    await expect(page.getByText('فشل', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'تراجع عن هذا الاستيراد' })).toBeVisible();
    expect(
      await sql("select status, created_count, updated_count from crm.import_batches where workspace_id = $1 and file_name = 'broken.csv'", [WORKSPACE]),
    ).toEqual([{ status: 'failed', created_count: 0, updated_count: 0 }]);
  });
});
