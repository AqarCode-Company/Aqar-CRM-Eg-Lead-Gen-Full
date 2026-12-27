/**
 * The follow-ups card: a client who had four attempts and never answered waits for a decision, and
 * another round puts it back among the ones that are due.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { HOTEL, OTHER_HOTEL, openSignedIn, query } from '../lib/crm-sales.mjs';

const APP = appFor('crm-sales');
const clear = () =>
  query("delete from crm.comms_events where workspace_id = $1 and (external_id like 'e2e-followup-%' or external_id like 'followup-round:%')", [
    APP.workspaceId,
  ]);

test.use({ baseURL: APP.origin });

test.describe('rounds of attempts on the follow-ups screen', () => {
  // Another journey closes one of these clients, and a closed client is not followed up.
  let stages = [];
  const setStage = (company, stage) => query('update crm.companies set current_stage_code = $2 where id = $1', [company, stage]);

  test.beforeAll(async () => {
    await clear();
    stages = await query('select id, current_stage_code from crm.companies where workspace_id = $1 and name_ar = any($2)', [
      APP.workspaceId,
      [HOTEL, OTHER_HOTEL],
    ]);
    for (const { id } of stages) await setStage(id, 'contacted');
    for (const [hotel, days] of [[HOTEL, [40, 30, 20, 10]], [OTHER_HOTEL, [2]]]) {
      for (const ago of days) {
        await query(
          `insert into crm.comms_events (id, workspace_id, external_id, channel, direction, occurred_at, company_id, subject)
           select $3, workspace_id, $3, 'email', 'out', now() - make_interval(days => $4), id, 'موقع بحجز مباشر'
             from crm.companies where workspace_id = $1 and name_ar = $2`,
          [APP.workspaceId, hotel, `e2e-followup-${ago}`, ago],
        );
      }
    }
  });
  test.afterAll(async () => {
    await clear();
    for (const { id, current_stage_code: stage } of stages) await setStage(id, stage);
  });

  test('four attempts wait for a decision, and another round makes the client due', async ({ page }) => {
    await openSignedIn(page, APP, '/follow-ups');
    const card = page.locator('#crm-main .crm-panel').filter({ has: page.getByText('جولات التواصل', { exact: true }) });
    const row = card.getByRole('row').filter({ hasText: HOTEL });
    await expect(row).toContainText('مستني قرارك');
    await expect(row).toContainText('4/4');
    await expect(card.getByRole('row').filter({ hasText: OTHER_HOTEL })).toContainText('لسه بدري');

    await row.getByRole('button', { name: /ابدأ جولة جديدة/ }).click();
    await expect(row).toContainText('معاده جه');
    await expect(row).toContainText('0/4');
  });
});
