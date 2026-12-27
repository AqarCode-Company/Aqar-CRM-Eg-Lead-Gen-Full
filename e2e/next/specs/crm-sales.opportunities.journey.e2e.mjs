/**
 * Opportunities: open a deal on a company, move it on the board, and close it as lost with a reason.
 */
import { expect, test } from '@playwright/test';
import { choose, companyIdByName, failAction, field, HOTEL, openSignedIn, query } from '../lib/crm-sales.mjs';
import { appFor } from '../lib/config.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('crm-sales');
const TITLE = 'فرصة اختبار الرحلة';
test.use({ baseURL: APP.origin });

test.describe('crm-sales opportunities journey', () => {
  let companyId;

  test.beforeAll(async () => {
    await seedWorkspace(APP);
    companyId = await companyIdByName(APP, HOTEL);
  });

  const readDeal = async () => {
    const [row] = await query(
      `select id, workspace_id, company_id, stage_code, status, lost_reason, estimated_value::int as value
         from crm.opportunities where workspace_id = $1 and title = $2`,
      [APP.workspaceId, TITLE],
    );
    return row ?? null;
  };

  test('creates a deal, moves its stage, and will not lose it without a reason', async ({ page }) => {
    await openSignedIn(page, APP, `/companies/${companyId}`);
    await page.getByRole('tab', { name: /الفرص/ }).click();
    await page.getByRole('button', { name: 'إضافة فرصة' }).click();
    await field(page, 'عنوان الفرصة').locator('input').fill(TITLE);
    await field(page, 'القيمة التقديرية').locator('input').fill('75000');
    await page.getByRole('button', { name: 'حفظ', exact: true }).click();
    await expect(page.locator('#crm-main').getByText(TITLE)).toBeVisible();
    expect(await readDeal()).toMatchObject({
      workspace_id: APP.workspaceId,
      company_id: companyId,
      stage_code: 'new',
      status: 'open',
      value: 75000,
    });

    // The board: the card's own stage control, which is also the keyboard's way to move a card.
    await page.goto('/opportunities');
    const stage = page.getByRole('combobox', { name: `مرحلة الفرصة — ${TITLE}` });
    await expect(stage).toHaveText('جديد');
    await choose(page, stage, 'مؤهل');
    await expect.poll(async () => (await readDeal()).stage_code).toBe('qualified');
    await expect(stage).toHaveText('مؤهل');

    const [move] = await query(
      `select summary, company_id from crm.activities
        where workspace_id = $1 and type = 'stage_change' and opportunity_id = $2`,
      [APP.workspaceId, (await readDeal()).id],
    );
    expect(move).toEqual({ summary: 'new → qualified', company_id: companyId });

    // Lost needs a reason: the empty form stays open and nothing is written.
    await choose(page, stage, 'خسرناه');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'تأكيد' }).click();
    await expect(dialog).toBeVisible();
    expect((await readDeal()).status).toBe('open');
    await dialog.locator('textarea').fill('اختاروا شركة تانية');
    await dialog.getByRole('button', { name: 'تأكيد' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await readDeal()).toMatchObject({
      stage_code: 'lost',
      status: 'lost',
      lost_reason: 'اختاروا شركة تانية',
    });
  });

  test('puts the card back when a move fails, and has words for no results and a failed read', async ({ page }) => {
    await openSignedIn(page, APP, '/opportunities');
    const stage = page.getByRole('combobox', { name: 'مرحلة الفرصة — إدارة سوشيال ميديا' });
    await expect(stage).toHaveText('تم التواصل');
    let recover = await failAction(page, 'write');
    await choose(page, stage, 'مؤهل');
    await expect(page.getByRole('alert').or(page.getByRole('status')).filter({ hasText: /\S/ }).first()).toBeVisible();
    await expect(stage).toHaveText('تم التواصل');
    await recover();

    await page.locator('#crm-main').getByPlaceholder(/ابحث باسم الشركة/).fill('لا فرصة بهذا الاسم');
    await expect(page.getByText('لا توجد بيانات')).toBeVisible();

    recover = await failAction(page, 'board');
    await page.reload();
    const retry = page.getByRole('button', { name: 'إعادة المحاولة' });
    await expect(retry).toBeVisible();
    await recover();
    await retry.click();
    await expect(stage).toBeVisible();
  });
});
