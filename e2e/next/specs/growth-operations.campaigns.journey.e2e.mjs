/**
 * Campaigns: a draft with targets -> the readiness line -> reopened after a reload with the same
 * audience and text -> approved, which only marks it approved. An audience over the limit is refused.
 * The app never sends: nothing here drains the queue.
 */
import { expect, test } from '@playwright/test';
import { SEEDED_COMPANY } from '../lib/config.mjs';
import { APP, WORKSPACE, openScreen, resetWorkspace, sql } from '../lib/growth.mjs';

const NAME = 'حملة اختبار الرحلة';
const BODY = 'أهلا، دي رسالة اختبار الرحلة.';

test.use({ baseURL: APP.origin });

test.describe('growth-operations campaigns journey', () => {
  test.beforeAll(() => resetWorkspace('campaigns'));

  test('saves a draft, reopens it and approves it', async ({ page }) => {
    await openScreen(page, '/campaigns');
    await page.getByRole('button', { name: 'حملة جديدة' }).click();
    const readiness = page.getByText('جاهزية الإرسال بتتحسب وقت التشغيل من الطابور الحقيقي');
    await expect(readiness).toBeVisible();

    await page.getByLabel('اسم الحملة').fill(NAME);
    // A sequence with no text is refused in words, not with the server's log line.
    await page.getByRole('button', { name: 'حفظ كمسودة' }).click();
    await expect(page.locator('#crm-main').getByRole('alert')).toContainText('كل رسالة في التسلسل لازم يكون فيها نص');

    await page.getByLabel('نص الرسالة 1').fill(BODY);
    await page.getByLabel('الموضوع 1').fill('موضوع الاختبار');
    await page.getByRole('button', { name: 'إزالة' }).first().click();
    const total = page.getByText(/^الإجمالي: \d+$/);
    const totalText = await total.innerText();
    await page.getByRole('button', { name: 'حفظ كمسودة' }).click();
    await expect(page.getByText('تم الحفظ كمسودة.')).toBeVisible();

    const [campaign] = await sql('select id, status from crm.campaigns where workspace_id = $1 and name = $2', [WORKSPACE, NAME]);
    expect(campaign.status).toBe('draft');
    const targets = await sql('select company_id, channel, address from crm.campaign_targets where campaign_id = $1', [campaign.id]);
    expect(totalText).toBe(`الإجمالي: ${targets.length}`);
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      expect(target.address).toEqual(target.channel === 'email' ? expect.stringContaining('@') : expect.not.stringContaining('@'));
    }

    await page.reload();
    await page.getByRole('button', { name: `كمّل المسودة: ${NAME}` }).click();
    await expect(page.getByLabel('نص الرسالة 1')).toHaveValue(BODY);
    await expect(page.getByLabel('اسم الحملة')).toHaveValue(NAME);
    await expect(total).toHaveText(totalText);

    await page.getByRole('button', { name: 'اعتماد الحملة' }).click();
    await expect(page.getByText('تم اعتماد الحملة')).toBeVisible();
    // The composer lets go of an approved campaign: the reader is back on the list, where it says so.
    await expect(page.getByLabel('اسم الحملة')).toHaveCount(0);
    await expect(page.getByRole('listitem').filter({ hasText: NAME })).toContainText('معتمدة');
    const saved = await sql('select status, name from crm.campaigns where workspace_id = $1', [WORKSPACE]);
    expect(saved).toEqual([{ status: 'approved', name: NAME }]);
  });

  test('refuses an audience over the limit instead of cutting it', async ({ page }) => {
    let saves = 0;
    await page.route('**/api/db/campaign-signals', async (route) => {
      const response = await route.fetch();
      const { companies } = await response.json();
      const seeded = companies.find((company) => company.name_ar === SEEDED_COMPANY.nameAr);
      const many = Array.from({ length: 1001 }, (_, index) => ({ ...seeded, id: `many-${index}` }));
      await route.fulfill({ response, json: { companies: many, count: many.length } });
    });
    page.on('request', (request) => {
      if (request.url().endsWith('/campaign-save')) saves += 1;
    });
    await openScreen(page, '/campaigns');
    await page.getByRole('button', { name: 'حملة جديدة' }).click();
    await expect(page.getByText('الإجمالي: 1001')).toBeVisible();
    await page.getByLabel('نص الرسالة 1').fill(BODY);
    await page.getByRole('button', { name: 'حفظ كمسودة' }).click();
    await expect(page.locator('#crm-main').getByRole('alert')).toContainText('قائمة المستهدفين أكبر من الحد');
    expect(saves).toBe(0);
  });
});
