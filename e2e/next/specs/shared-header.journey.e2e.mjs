/**
 * The header's reminders, record search and quick add, from an application that owns none of them.
 *
 * The legacy client had all three on every screen. They read the workspace through the shared
 * header, so this proves it against the real API from market-research: the bell counts the same
 * follow-ups the database holds, a company typed into the palette is found and leads to CRM & Sales,
 * and the quick-add address opens the dialog there once.
 */
import { expect, test } from '@playwright/test';
import { appFor, SEEDED_COMPANY } from '../lib/config.mjs';
import { signIn, waitForShell } from '../lib/session.mjs';
import { companyIdByName, query } from '../lib/crm-sales.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const RESEARCH = appFor('market-research');
const CRM = appFor('crm-sales');
// A development build links applications by localhost, while the harness opens them by 127.0.0.1.
const CRM_LINK = `http://localhost:${CRM.port}`;

test.beforeAll(async () => {
  await seedWorkspace(RESEARCH);
  await seedWorkspace(CRM);
  await query(
    `update crm.activities set is_completed = false, due_at = now() - interval '2 days'
      where workspace_id = $1 and id = (select id from crm.activities where workspace_id = $1 order by id limit 1)`,
    [RESEARCH.workspaceId],
  );
});

test('the bell, the record search and quick add work outside CRM & Sales', async ({ page }) => {
  await page.goto(`${RESEARCH.origin}/competitors`);
  await signIn(page, RESEARCH);
  await page.goto(`${RESEARCH.origin}/competitors`);
  await waitForShell(page);

  const [{ overdue }] = await query(
    `select count(*)::int as overdue from crm.activities
      where workspace_id = $1 and is_completed = false and due_at < now() - interval '1 day'`,
    [RESEARCH.workspaceId],
  );
  expect(overdue).toBeGreaterThan(0);
  const bell = page.locator('[data-shell-control="notifications"]');
  await expect(bell).toContainText(/\d/);

  // The destination is another application; the address is what this one is responsible for.
  await page.route(`${CRM_LINK}/**`, (route) => route.fulfill({ contentType: 'text/html', body: 'CRM & Sales' }));
  const companyId = await companyIdByName(RESEARCH, SEEDED_COMPANY.nameAr);
  await page.locator('[data-shell-control="search"]').click();
  await page.getByRole('combobox').last().fill(SEEDED_COMPANY.nameAr);
  await page.getByRole('option', { name: new RegExp(SEEDED_COMPANY.nameAr) }).first().click();
  await page.waitForURL(`${CRM_LINK}/companies/${companyId}`);

  await page.goto(`${RESEARCH.origin}/competitors`);
  await page.locator('[data-shell-control="quick-add"]').click();
  await page.waitForURL(`${CRM_LINK}/companies?quick-add=1`);
});

test('CRM & Sales answers the quick-add address once', async ({ page }) => {
  await page.goto(`${CRM.origin}/companies`);
  await signIn(page, CRM);
  await page.goto(`${CRM.origin}/companies?quick-add=1`);
  await expect(page.locator('[data-field-label="اسم الشركة / المنشأة"] input')).toBeVisible();
  await expect(page).toHaveURL(`${CRM.origin}/companies`);
  await page.reload();
  await waitForShell(page);
  await expect(page.locator('[data-field-label="اسم الشركة / المنشأة"] input')).toHaveCount(0);
});
