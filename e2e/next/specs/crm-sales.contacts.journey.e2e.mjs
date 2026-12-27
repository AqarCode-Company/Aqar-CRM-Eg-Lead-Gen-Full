/**
 * Contacts: find one from the list, add another to its company, correct it, and read both writes back.
 */
import { expect, test } from '@playwright/test';
import { companyIdByName, failAction, field, HOTEL, openSignedIn, query } from '../lib/crm-sales.mjs';
import { appFor } from '../lib/config.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('crm-sales');
const NAME = 'مسؤولة اختبار جهات الاتصال';
test.use({ baseURL: APP.origin });

test.describe('crm-sales contacts journey', () => {
  let companyId;

  test.beforeAll(async () => {
    await seedWorkspace(APP);
    companyId = await companyIdByName(APP, HOTEL);
  });

  const readContact = async () => {
    const [row] = await query(
      `select id, workspace_id, company_id, full_name, job_title, phone_e164, email, has_whatsapp, is_primary
         from crm.contacts where workspace_id = $1 and full_name = $2 and is_deleted = false`,
      [APP.workspaceId, NAME],
    );
    return row ?? null;
  };

  test('adds a contact to a company, edits it, and the list shows the edit', async ({ page }) => {
    await openSignedIn(page, APP, '/contacts');
    await page.getByRole('row').filter({ hasText: HOTEL }).getByRole('button').first().click();
    await expect(page).toHaveURL(new RegExp(`/companies/${companyId}$`));
    await page.getByRole('tab', { name: /جهات الاتصال/ }).click();

    await page.getByRole('button', { name: 'إضافة جهة اتصال' }).click();
    await field(page, 'الاسم الكامل').locator('input').fill(NAME);
    await field(page, 'المسمى الوظيفي').locator('input').fill('مديرة الحجوزات');
    await field(page, 'الهاتف').locator('input').fill('01012345678');
    await page.getByRole('button', { name: 'حفظ', exact: true }).click();

    const edit = page.getByRole('button', { name: `تعديل: ${NAME}` });
    await expect(edit).toBeVisible();
    const created = await readContact();
    expect(created).toMatchObject({
      workspace_id: APP.workspaceId,
      company_id: companyId,
      job_title: 'مديرة الحجوزات',
      phone_e164: '+201012345678',
      email: null,
      has_whatsapp: true,
      is_primary: false,
    });

    // The form opens on what the record holds, and saves only what changed.
    await edit.click();
    await expect(field(page, 'الهاتف').locator('input')).toHaveValue('01012345678');
    await field(page, 'المسمى الوظيفي').locator('input').fill('مديرة التشغيل');
    await field(page, 'البريد الإلكتروني').locator('input').fill('ops@example.test');
    await page.getByRole('button', { name: 'حفظ', exact: true }).click();
    await expect(page.getByText('مديرة التشغيل')).toBeVisible();

    expect(await readContact()).toEqual({ ...created, job_title: 'مديرة التشغيل', email: 'ops@example.test' });
    const [audit] = await query(
      `select changed_fields from crm.audit_logs
        where workspace_id = $1 and entity = 'contact' and action = 'update' and entity_id = $2`,
      [APP.workspaceId, companyId],
    );
    expect([...audit.changed_fields].sort()).toEqual(['email', 'jobTitle']);

    await page.goto('/contacts');
    await expect(page.getByRole('row').filter({ hasText: NAME })).toContainText('مديرة التشغيل');
  });

  test('has words for an empty result and for a failed read', async ({ page }) => {
    await openSignedIn(page, APP, '/contacts');
    const search = page.locator('#crm-main').getByPlaceholder('بحث');
    await search.fill('لا أحد بهذا الاسم');
    await expect(page.getByText('لا توجد بيانات')).toBeVisible();

    const recover = await failAction(page, 'contacts-page');
    await search.fill('محمود');
    const retry = page.getByRole('button', { name: 'إعادة المحاولة' });
    await expect(retry).toBeVisible();
    await recover();
    await retry.click();
    await expect(page.getByRole('row').filter({ hasText: 'محمود' }).first()).toBeVisible();
  });
});
