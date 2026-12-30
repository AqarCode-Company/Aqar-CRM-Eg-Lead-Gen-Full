/** A reviewed CRM requirement reaches the commercial draft through the real workspace API. */
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { appFor, SEEDED_COMPANY } from '../lib/config.mjs';
import { choose, companyIdByName, field, query } from '../lib/crm-sales.mjs';
import { signIn, waitForShell } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const crm = appFor('crm-sales');
const commercial = appFor('commercial-hub');

test('a linked CRM requirement suggests a published plan in the proposal', async ({ page }) => {
  test.setTimeout(240_000);
  // Both applications use the same signed-in workspace for this cross-app journey.
  await seedWorkspace(commercial);
  const companyId = await companyIdByName(commercial, SEEDED_COMPANY.nameAr);
  const [company] = await query('select sector_id from crm.companies where workspace_id = $1 and id = $2',
    [commercial.workspaceId, companyId]);
  const systemId = randomUUID();
  const clientName = `عميل رحلة الربط ${systemId}`;
  await query(`insert into crm.market_systems
    (id, workspace_id, sector_id, code, name_ar, name_en, category, stance, plan_id)
    values ($1, $2, $3, $1, 'نظام الحجز للاختبار', 'Test booking system', 'direct_sales', 'build', 'start')`,
  [systemId, commercial.workspaceId, company.sector_id]);
  try {
    await page.goto(`${crm.origin}/companies/${companyId}`);
    await signIn(page, commercial);
    await page.goto(`${crm.origin}/companies/${companyId}`);
    await waitForShell(page);
    await page.getByRole('button', { name: 'تعديل الملف' }).click();
    await page.getByLabel('الوظائف المطلوبة').fill('الحجز المباشر');
    await choose(page, field(page, 'الحجز المباشر').getByRole('combobox'), 'نظام الحجز للاختبار');
    await page.getByRole('button', { name: 'حفظ', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'تم حفظ الملف' })).toBeVisible();
    const [saved] = await query('select business_profile from crm.companies where workspace_id = $1 and id = $2',
      [commercial.workspaceId, companyId]);
    expect(saved.business_profile.requirementLinks).toEqual([{ requirement: 'الحجز المباشر', systemId }]);

    await page.goto(commercial.origin);
    await signIn(page, commercial);
    await page.goto(`${commercial.origin}/proposals?company=${encodeURIComponent(companyId)}`);
    await expect(page.getByText('الحجز المباشر', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/نظام الحجز للاختبار/).first()).toBeVisible();
    await page.getByRole('button', { name: 'طبّق الاقتراحات بدل الاختيارات الحالية' }).click();
    await page.getByLabel('اسم العميل').fill(clientName);
    await page.getByRole('button', { name: 'احفظ المسودة' }).click();
    await expect(page.getByRole('button', { name: 'احفظ المسودة' })).toBeHidden({ timeout: 60_000 });
    const [proposal] = await query(`select tier_id, status from crm.commercial_proposals
      where workspace_id = $1 and company_id = $2 and client_name = $3 order by created_at desc limit 1`,
    [commercial.workspaceId, companyId, clientName]);
    expect(proposal).toMatchObject({ tier_id: 'start', status: 'draft' });
  } finally {
    try {
      // The next spec reseeds companies, so remove only this test's draft first.
      await query(`delete from crm.commercial_proposals where workspace_id = $1 and company_id = $2
        and client_name = $3 and status = 'draft'`, [commercial.workspaceId, companyId, clientName]);
    } finally {
      await query('delete from crm.market_systems where workspace_id = $1 and id = $2', [commercial.workspaceId, systemId]);
    }
  }
});
