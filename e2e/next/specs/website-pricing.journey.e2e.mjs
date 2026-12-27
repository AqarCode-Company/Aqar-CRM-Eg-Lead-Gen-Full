/**
 * The published price list, end to end: open the editor as a pricing admin -> change one plan's price
 * -> save -> read the plan and its history row out of PostgreSQL -> see the change after a reload.
 *
 * The plan is put back afterwards. It is platform data, not workspace data, so no seed resets it and
 * the proposals journey prices from the same rows.
 */
import pg from 'pg';
import { expect, test } from '@playwright/test';
import { pgConnectionOptions } from '../../../api/_lib/pgConnectionOptions.js';
import { appFor, DATABASE_URL } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('commercial-hub');
const PLAN = 'design';
test.use({ baseURL: APP.origin });

test.describe('commercial-hub website pricing journey', () => {
  let db;
  let original;

  test.beforeAll(async () => {
    await seedWorkspace(APP);
    db = new pg.Client(pgConnectionOptions(DATABASE_URL));
    await db.connect();
    const { rows } = await db.query('select price_egp, version from crm.website_pricing_plans where id = $1', [PLAN]);
    original = rows[0];
  });

  test.afterAll(async () => {
    if (!db) return;
    if (original) {
      await db.query('delete from crm.website_pricing_history where plan_id = $1 and actor_uid = $2', [PLAN, APP.workspaceId]);
      await db.query('update crm.website_pricing_plans set price_egp = $2, version = $3 where id = $1', [
        PLAN,
        original.price_egp,
        original.version,
      ]);
    }
    await db.end();
  });

  test('publishes a new price, with the change on record', async ({ page }) => {
    const next = Number(original.price_egp) + 125;

    await page.goto('/websites/pricing');
    await signIn(page, APP);
    await page.goto('/websites/pricing');
    await settle(page);

    const price = page.locator('[data-field-label="السعر (جنيه مصري)"] input');
    await expect(price).toHaveValue(String(original.price_egp));
    const save = page.getByRole('button', { name: 'احفظ وانشر' });
    await expect(save).toBeDisabled();
    await price.fill(String(next));
    await save.click();
    await expect(page.getByText('اتحفظ في أسعار الموقع.')).toBeVisible();

    const { rows: plans } = await db.query('select price_egp, version from crm.website_pricing_plans where id = $1', [PLAN]);
    expect(Number(plans[0].price_egp)).toBe(next);
    expect(plans[0].version).toBe(original.version + 1);
    const { rows: history } = await db.query(
      'select before_values, after_values from crm.website_pricing_history where plan_id = $1 and actor_uid = $2',
      [PLAN, APP.workspaceId],
    );
    expect(history).toHaveLength(1);
    expect(Number(history[0].before_values.priceEgp)).toBe(Number(original.price_egp));
    expect(Number(history[0].after_values.priceEgp)).toBe(next);

    await page.reload();
    await expect(price).toHaveValue(String(next));
  });
});
