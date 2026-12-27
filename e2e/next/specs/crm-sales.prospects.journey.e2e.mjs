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
    // The coverage card above the list has a table of its own.
    await expect(page.getByRole('table').last().getByRole('row')).toHaveCount(2);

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

  test('excluding a client closes the deal in play and keeps the won one', async ({ page }) => {
    // One won deal and one still open, on the same company.
    await query(
      `update crm.opportunities o
          set stage_code = 'won', status = 'won',
              stage_id = (select s.id from crm.pipeline_stages s
                           where s.workspace_id = o.workspace_id and s.sector_id = o.sector_id and s.code = 'won')
        where o.company_id = $1 and o.workspace_id = $2`,
      [companyId, APP.workspaceId],
    );
    await query(
      `insert into crm.opportunities (id, workspace_id, company_id, sector_id, title, stage_code, stage_id, status)
       select 'e2e-open-deal', c.workspace_id, c.id, c.sector_id, 'Second deal', s.code, s.id, 'open'
         from crm.companies c
         join crm.pipeline_stages s
           on s.workspace_id = c.workspace_id and s.sector_id = c.sector_id and s.code = 'qualified'
        where c.id = $1 and c.workspace_id = $2`,
      [companyId, APP.workspaceId],
    );

    await openSignedIn(page, APP, '/prospects');
    const row = page.getByRole('row').filter({ hasText: HOTEL });
    await choose(page, row.getByRole('combobox'), 'مستبعد');

    const deals = () =>
      query(
        `select o.status, o.stage_code, s.code as stage
           from crm.opportunities o
           left join crm.pipeline_stages s on s.id = o.stage_id and s.workspace_id = o.workspace_id
          where o.company_id = $1 and o.workspace_id = $2 order by o.status`,
        [companyId, APP.workspaceId],
      );
    await expect.poll(deals).toEqual([
      { status: 'lost', stage_code: 'lost', stage: 'lost' },
      { status: 'won', stage_code: 'won', stage: 'won' },
    ]);
    const [company] = await query('select current_stage_code from crm.companies where id = $1', [companyId]);
    expect(company.current_stage_code).toBe('lost');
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
