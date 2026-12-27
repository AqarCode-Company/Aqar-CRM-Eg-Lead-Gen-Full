/**
 * Activities: log what happened on a company, plan what happens next, and find both where a person
 * would look - the company's own timeline and the activities list.
 */
import { expect, test } from '@playwright/test';
import { choose, companyIdByName, failAction, field, HOTEL, openSignedIn, pickDay, query } from '../lib/crm-sales.mjs';
import { appFor, FIXED_INSTANT } from '../lib/config.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('crm-sales');
const NOTE = 'مكالمة اختبار: العميل طلب عرض سعر';
const PLAN = 'متابعة اختبار: إرسال العرض النهائي';
test.use({ baseURL: APP.origin });

test.describe('crm-sales activities journey', () => {
  let companyId;

  test.beforeAll(async () => {
    await seedWorkspace(APP);
    companyId = await companyIdByName(APP, HOTEL);
  });

  test('logs an interaction and plans a follow-up on the same company', async ({ page }) => {
    await openSignedIn(page, APP, `/companies/${companyId}`);
    await page.getByRole('tab', { name: /سجل الأنشطة/ }).click();

    await page.getByRole('button', { name: 'سجّل تفاعل' }).click();
    await page.getByPlaceholder('ملخص المكالمة أو المحادثة…').fill(NOTE);
    await page.getByRole('button', { name: 'حفظ', exact: true }).click();
    // The form holds the same words until the save lands, so the text alone does not prove a save.
    await expect(page.getByPlaceholder('ملخص المكالمة أو المحادثة…')).toHaveCount(0);
    await expect(page.locator('#crm-main').getByText(NOTE)).toBeVisible();
    const [logged] = await query(
      'select workspace_id, channel, direction, source from crm.comms_events where company_id = $1 and body = $2',
      [companyId, NOTE],
    );
    expect(logged).toEqual({ workspace_id: APP.workspaceId, channel: 'call', direction: 'out', source: 'manual' });

    await page.getByRole('button', { name: 'إضافة متابعة' }).click();
    await choose(page, field(page, 'نوع النشاط').getByRole('combobox'), 'اجتماع');
    await field(page, 'الخطوة القادمة').locator('textarea').fill(PLAN);
    await pickDay(page, 'تاريخ الاستحقاق', 3);
    await page.getByRole('button', { name: 'حفظ', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('#crm-main').getByText(PLAN)).toBeVisible();

    const [planned] = await query(
      'select workspace_id, company_id, type, is_completed from crm.activities where summary = $1 and workspace_id = $2',
      [PLAN, APP.workspaceId],
    );
    expect(planned).toEqual({
      workspace_id: APP.workspaceId,
      company_id: companyId,
      type: 'meeting',
      is_completed: false,
    });
    // Planning is not contacting: the date the prospects screen filters on did not move.
    const [company] = await query('select next_action, last_contact_at from crm.companies where id = $1', [companyId]);
    expect(company.next_action).toBe(PLAN);
    expect(company.last_contact_at.toISOString()).toBe(FIXED_INSTANT);

    await page.goto('/activities');
    await page.locator('#crm-main').getByPlaceholder(/ابحث باسم الشركة/).fill('متابعة اختبار');
    await expect(page.getByText(PLAN)).toBeVisible();
    await page.locator('#crm-main').getByRole('button', { name: HOTEL }).click();
    await expect(page).toHaveURL(new RegExp(`/companies/${companyId}$`));
  });

  test('has words for an empty result and for a failed read', async ({ page }) => {
    const recover = await failAction(page, 'query');
    await openSignedIn(page, APP, '/activities');
    const retry = page.getByRole('button', { name: 'إعادة المحاولة' });
    await expect(retry).toBeVisible();
    await recover();
    await retry.click();
    await expect(page.locator('#crm-main').getByText(HOTEL).first()).toBeVisible();
    await page.locator('#crm-main').getByPlaceholder(/ابحث باسم الشركة/).fill('لا نشاط بهذا الاسم');
    await expect(page.getByText('لا توجد بيانات')).toBeVisible();
  });
});
