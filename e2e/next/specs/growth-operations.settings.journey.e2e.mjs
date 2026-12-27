/**
 * The two trees everything else is filed under, edited in settings: business, niche and type, then
 * country, direction, governorate, city and village.
 */
import { expect, test } from '@playwright/test';
import { APP, WORKSPACE, choose, openScreen, resetWorkspace, sql } from '../lib/growth.mjs';

test.use({ baseURL: APP.origin });

/** The parts this journey adds, so a second run starts from the same place. */
const clear = async () => {
  await sql(
    `delete from crm.pipeline_stages where workspace_id = $1 and sector_id in
       (select id from crm.sectors where workspace_id = $1 and code like 'e2e_%')`,
    [WORKSPACE],
  );
  for (const level of ['type', 'niche', 'business']) {
    await sql(`delete from crm.sectors where workspace_id = $1 and code like 'e2e_%' and level = $2`, [WORKSPACE, level]);
  }
};

test.describe('the market and place trees', () => {
  test.beforeAll(async () => {
    await resetWorkspace();
    await clear();
  });
  test.afterAll(clear);

  test('a business, its niche and its type are added and can be filed under each other', async ({ page }) => {
    await openScreen(page, '/settings');
    await page.getByRole('tab', { name: 'السوق' }).click();
    const form = page.locator('#crm-main form');
    const add = async (level, code, name, parent) => {
      await choose(page, form.getByRole('combobox').first(), level);
      if (parent) await choose(page, form.getByRole('combobox').nth(1), parent);
      await form.getByRole('textbox').nth(0).fill(code);
      await form.getByRole('textbox').nth(1).fill(name);
      await form.getByRole('textbox').nth(2).fill(code);
      await form.getByRole('button', { name: 'إضافة' }).click();
      await expect(page.locator('#crm-main li').filter({ hasText: name }).first()).toBeVisible();
    };
    await add('بزنس', 'e2e_proptech', 'بروبتك');
    await add('نيش', 'e2e_stays', 'إقامة', 'بروبتك');
    await add('تيب', 'e2e_resorts', 'منتجعات', 'إقامة');

    const stored = await sql(
      `select t.code, n.code as niche, b.code as business,
              (select count(*)::int from crm.pipeline_stages s where s.sector_id = t.id) as stages
         from crm.sectors t join crm.sectors n on n.id = t.parent_id join crm.sectors b on b.id = n.parent_id
        where t.workspace_id = $1 and t.code = 'e2e_resorts'`,
      [WORKSPACE],
    );
    expect(stored).toEqual([{ code: 'e2e_resorts', niche: 'e2e_stays', business: 'e2e_proptech', stages: 8 }]);
  });

  test('a governorate moves to another direction and stays there', async ({ page }) => {
    await openScreen(page, '/settings');
    await page.getByRole('tab', { name: 'الدول والمناطق' }).click();
    const places = page.getByRole('region', { name: 'الأماكن' });
    const direction = places.getByRole('combobox').first();
    const governorate = (await direction.getAttribute('aria-label')).replace('الاتجاه: ', '');
    await choose(page, direction, 'الغرب');
    await expect
      .poll(() => sql(`select direction from crm.regions where workspace_id = $1 and name_ar = $2 and level = 'governorate'`, [WORKSPACE, governorate]))
      .toEqual([{ direction: 'west' }]);
    await expect(places.getByRole('heading', { name: /^الغرب/ })).toBeVisible();
  });
});
