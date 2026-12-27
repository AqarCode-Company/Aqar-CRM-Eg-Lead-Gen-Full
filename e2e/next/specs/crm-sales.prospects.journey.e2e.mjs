/**
 * Prospects: read a row's real state, filter, move it, find the move in PostgreSQL, open the record.
 *
 * The row under test sits in negotiation, a stage the picker does not list by name. The screen used
 * to fall back to the first option and call a live negotiation a cold prospect.
 */
import { expect, test } from '@playwright/test';
import { choose, companyIdByName, failAction, HOTEL, openSignedIn, query } from '../lib/crm-sales.mjs';
import { appFor } from '../lib/config.mjs';
import { settle } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('crm-sales');
test.use({ baseURL: APP.origin });

test.describe('crm-sales prospects journey', () => {
  let companyId;

  test.beforeAll(async () => {
    await seedWorkspace(APP);
    companyId = await companyIdByName(APP, HOTEL);
    await query("update crm.companies set current_stage_code = 'negotiation' where id = $1 and workspace_id = $2", [
      companyId,
      APP.workspaceId,
    ]);
  });

  test('shows the state a row is in, moves it, and opens its company', async ({ page }) => {
    await openSignedIn(page, APP, '/prospects');
    const row = page.getByRole('row').filter({ hasText: HOTEL });
    const state = row.getByRole('combobox');
    await expect(state).toHaveText('رد');

    // Picking the state it is already in is not a move: it must not fall back to "contacted".
    await choose(page, state, 'رد');
    await settle(page);
    const [untouched] = await query('select current_stage_code from crm.companies where id = $1', [companyId]);
    expect(untouched.current_stage_code).toBe('negotiation');

    // Filter by the state from the funnel, and by name.
    await page.getByRole('button', { name: /^رد/ }).click();
    await page.getByRole('textbox', { name: 'بحث' }).fill('أزور');
    await expect(page.getByRole('row')).toHaveCount(2);

    await choose(page, state, 'تنفيذ');
    // It left the filtered state, so the list under that filter no longer holds it.
    await expect(row).toHaveCount(0);
    await expect(page.getByText('مفيش سجلات تحت الفلاتر دي.')).toBeVisible();

    const [company] = await query(
      'select current_stage_code, workspace_id from crm.companies where id = $1',
      [companyId],
    );
    expect(company).toEqual({ current_stage_code: 'won', workspace_id: APP.workspaceId });
    const deals = await query(
      'select stage_code, status from crm.opportunities where company_id = $1 and workspace_id = $2',
      [companyId, APP.workspaceId],
    );
    expect(deals).toEqual([{ stage_code: 'won', status: 'won' }]);

    // The other state holds it now, and the name opens the record.
    await page.getByRole('button', { name: /^تنفيذ/ }).click();
    await page.getByRole('button', { name: HOTEL, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/companies/${companyId}$`));
  });

  test('gives every panel its own room on a laptop screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openSignedIn(page, APP, '/prospects');
    await expect(page.getByRole('row').filter({ hasText: HOTEL })).toBeVisible();
    const squeezed = await page.locator('#crm-main .crm-page-stack > *').evaluateAll((blocks) =>
      blocks.filter((block) => block.scrollHeight > block.clientHeight + 1).map((block) => block.className),
    );
    expect(squeezed, 'panels shorter than what they hold').toEqual([]);
  });

  test('says so when the list cannot be read', async ({ page }) => {
    await openSignedIn(page, APP, '/prospects');
    await expect(page.getByRole('row').filter({ hasText: HOTEL })).toBeVisible();
    const recover = await failAction(page, 'prospects-list');
    await page.getByRole('textbox', { name: 'بحث' }).fill('فندق');
    await expect(page.locator('#crm-main').getByRole('alert')).toBeVisible();
    await recover();
    await page.getByRole('textbox', { name: 'بحث' }).fill('أزور');
    await expect(page.locator('#crm-main').getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('row').filter({ hasText: HOTEL })).toBeVisible();
  });
});
