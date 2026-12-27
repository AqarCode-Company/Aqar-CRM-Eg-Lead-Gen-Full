/**
 * The follow-ups card: a client who had four attempts and never answered waits for a decision, and
 * another round puts it back among the ones that are due.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { openSignedIn, query } from '../lib/crm-sales.mjs';

const APP = appFor('crm-sales');
// Clients of this journey alone: the others log calls on the seeded hotels, and every call counts.
const WAITING = { id: 'e2e-rounds-waiting', name: 'فندق جولة مكتملة', attempts: [40, 30, 20, 10] };
const EARLY = { id: 'e2e-rounds-early', name: 'فندق جولة في أولها', attempts: [2] };
const CLIENTS = [WAITING, EARLY];

const clear = async () => {
  const ids = CLIENTS.map((client) => client.id);
  await query('delete from crm.comms_events where workspace_id = $1 and company_id = any($2)', [APP.workspaceId, ids]);
  await query('delete from crm.companies where workspace_id = $1 and id = any($2)', [APP.workspaceId, ids]);
};

test.use({ baseURL: APP.origin });

test.describe('rounds of attempts on the follow-ups screen', () => {
  test.beforeAll(async () => {
    await clear();
    for (const { id, name, attempts } of CLIENTS) {
      await query(
        `insert into crm.companies (id, workspace_id, name_ar, sector_id, country_id, current_stage_code)
         select $1, $2, $3, sector_id, country_id, 'contacted' from crm.companies where workspace_id = $2 limit 1`,
        [id, APP.workspaceId, name],
      );
      for (const ago of attempts) {
        await query(
          `insert into crm.comms_events (id, workspace_id, external_id, channel, direction, occurred_at, company_id, subject)
           values ($1, $2, $1, 'email', 'out', now() - make_interval(days => $3), $4, 'موقع بحجز مباشر')`,
          [`e2e-followup-${ago}`, APP.workspaceId, ago, id],
        );
      }
    }
  });
  test.afterAll(clear);

  test('four attempts wait for a decision, and another round makes the client due', async ({ page }) => {
    await openSignedIn(page, APP, '/follow-ups');
    const card = page.locator('#crm-main .crm-panel').filter({ has: page.getByText('جولات التواصل', { exact: true }) });
    const row = card.getByRole('row').filter({ hasText: WAITING.name });
    await expect(row).toContainText('مستني قرارك');
    await expect(row).toContainText('4/4');
    await expect(card.getByRole('row').filter({ hasText: EARLY.name })).toContainText('لسه بدري');

    await row.getByRole('button', { name: /ابدأ جولة جديدة/ }).click();
    await expect(row).toContainText('معاده جه');
    await expect(row).toContainText('0/4');
  });
});
