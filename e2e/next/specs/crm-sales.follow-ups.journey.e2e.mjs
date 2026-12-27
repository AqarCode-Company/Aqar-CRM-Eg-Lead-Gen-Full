/**
 * Follow-ups: from an empty queue, to a planned call, to a completed one with the next step booked.
 *
 * The browser sits in New York and the workspace in Cairo on purpose. A due date is a day in the
 * workspace, whoever types it, so the row has to hold ten in the morning in Cairo.
 */
import { expect, test } from '@playwright/test';
import { companyIdByName, field, HOTEL, openSignedIn, pickDay, query } from '../lib/crm-sales.mjs';
import { appFor } from '../lib/config.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('crm-sales');
const FIRST = 'متابعة أولى: تأكيد الميعاد';
const NEXT = 'متابعة تانية: توقيع العقد';
const FORGOTTEN = 'متابعة منسية من زمان';
test.use({ baseURL: APP.origin, timezoneId: 'America/New_York' });

test.describe('crm-sales follow-ups journey', () => {
  let companyId;

  test.beforeAll(async () => {
    await seedWorkspace(APP);
    companyId = await companyIdByName(APP, HOTEL);
  });

  const readFollowUp = async (summary) => {
    const [row] = await query(
      `select is_completed, outcome, workspace_id, company_id,
              to_char(due_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') as due
         from crm.activities where workspace_id = $1 and summary = $2`,
      [APP.workspaceId, summary],
    );
    return row ?? null;
  };

  test('plans a follow-up, completes it, and books the next one', async ({ page }) => {
    await openSignedIn(page, APP, '/follow-ups');
    await expect(page.getByText('لا توجد بيانات')).toBeVisible();

    await page.goto(`/companies/${companyId}`);
    await page.getByRole('tab', { name: /سجل الأنشطة/ }).click();
    await page.getByRole('button', { name: 'إضافة متابعة' }).click();
    await field(page, 'الخطوة القادمة').locator('textarea').fill(FIRST);
    // No date, no follow-up: the form holds.
    await page.getByRole('button', { name: 'حفظ', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const due = await pickDay(page, 'تاريخ الاستحقاق', 3);
    await page.getByRole('button', { name: 'حفظ', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await readFollowUp(FIRST)).toEqual({
      is_completed: false,
      outcome: null,
      workspace_id: APP.workspaceId,
      company_id: companyId,
      due: `${due} 10:00`,
    });

    await page.goto('/follow-ups');
    await page.getByRole('button', { name: /هذا الأسبوع/ }).click();
    await expect(page.getByText(FIRST)).toBeVisible();
    await page.getByRole('button', { name: 'إكمال النشاط' }).click();
    await field(page, 'النتيجة').locator('textarea').fill('اتأكد الميعاد');

    // A next step with no date is refused out loud, not dropped.
    await field(page, 'الخطوة القادمة').locator('input').fill(NEXT);
    await page.getByRole('button', { name: 'تأكيد' }).click();
    await expect(page.getByText('المتابعة الجديدة محتاجة خطوة وتاريخ مع بعض')).toBeVisible();
    expect((await readFollowUp(FIRST)).is_completed).toBe(false);

    const nextDue = await pickDay(page, 'تاريخ الاستحقاق', 5);
    await page.getByRole('button', { name: 'تأكيد' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // The first one left the queue and the next one took its place. The contact rounds table above
    // the queue still names the finished one, as the client's last attempt.
    const queued = page.locator('#crm-main :not(table *)');
    await expect(page.getByText(NEXT).and(queued)).toBeVisible();
    await expect(page.getByText(FIRST).and(queued)).toHaveCount(0);
    expect(await readFollowUp(FIRST)).toMatchObject({ is_completed: true, outcome: 'اتأكد الميعاد' });
    expect(await readFollowUp(NEXT)).toMatchObject({ is_completed: false, due: `${nextDue} 10:00` });
  });

  test('still shows an overdue follow-up behind hundreds of newer activities', async ({ page }) => {
    await query(
      `insert into crm.activities
         (id, workspace_id, company_id, company_name, type, summary, occurred_at, due_at, is_completed)
       select 'e2e-bulk-' || n, $1, $2, $3, 'note', 'نشاط أحدث ' || n, now(), null, true
         from generate_series(1, 510) n
       union all
       select 'e2e-forgotten', $1, $2, $3, 'call', $4, now() - interval '400 days', now() - interval '390 days', false`,
      [APP.workspaceId, companyId, HOTEL, FORGOTTEN],
    );
    await openSignedIn(page, APP, '/follow-ups');
    await page.getByRole('button', { name: /متأخرة/ }).click();
    await expect(page.getByText(FORGOTTEN)).toBeVisible();
  });
});
