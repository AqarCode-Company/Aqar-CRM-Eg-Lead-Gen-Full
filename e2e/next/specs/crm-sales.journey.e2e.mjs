/**
 * Next.js runtime journey for apps/crm-sales:
 *   signed out /companies -> sign in -> seeded directory renders in Arabic RTL ->
 *   add a company through the header's quick add -> land on its detail route ->
 *   find the company and its first opportunity in PostgreSQL -> see it in the directory.
 *
 * The database step is the point, the same way it is in `competitors.journey`: a screen that shows
 * the name the operator just typed proves the form re-rendered, not that the write landed. Quick add
 * writes the company, its first opportunity, its contact and its note in one batch, so this reads
 * the company back by the Arabic name the dialog filled and counts the opportunity the same batch
 * was supposed to create.
 */
import { expect, test } from '@playwright/test';
import { appFor, JOURNEY_COMPANY, SEEDED_COMPANY } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import {
  countOpenOpportunitiesForCompany,
  findAuditLogForEntity,
  findCompanyByNameAr,
  findContactForCompany,
  seedWorkspace,
} from '../lib/workspace.mjs';

const APP = appFor('crm-sales');
test.use({ baseURL: APP.origin });

test.describe('crm-sales companies journey', () => {
  let seededCounts;

  test.beforeAll(async () => {
    const seeded = await seedWorkspace(APP);
    seededCounts = seeded.counts;
  });

  test('requires sign-in, loads seeded companies in Arabic RTL, and adds a company through quick add', async ({ page }) => {
    // 1. Signed out, the route shows the sign-in form - not an empty directory.
    await page.goto('/companies');
    await expect(page.locator('input[type=email]')).toBeVisible();

    // 2. Sign in through the form the product shows.
    await signIn(page, APP);
    await page.goto('/companies');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    // The shell's landmark, by the id it owns (`ShellFrame`, mainId `crm-main`) - not by its tag.
    // `locator('main')` is a strict-mode locator, and `app/loading.tsx` is a route-level fallback that
    // sits *above* `(app)/layout.tsx`: while a streamed navigation is in flight its bare `<main>` is
    // still in the document next to `<main id="crm-main">`, the locator resolves to two, and
    // Playwright fails on the first resolution instead of waiting for one. Run 171 on #431 failed
    // here for exactly that reason, on a page that was correct. The id is also the stronger
    // assertion: it says the shell rendered, not that some `<main>` somewhere is visible.
    await expect(page.locator('#crm-main')).toBeVisible();

    // 3. The seeded workspace is on screen: a read through the Next runtime and the real API.
    await expect(page.getByRole('button', { name: SEEDED_COMPANY.nameAr }).first()).toBeVisible();
    await settle(page);

    expect(Number(seededCounts.companies)).toBeGreaterThan(0);
    await expect(page.locator('input[type=email]')).toHaveCount(0);

    // 4. Quick add is a shell surface: the header carries it on the route the operator is already on.
    await page.getByRole('button', { name: 'إضافة سريعة' }).click();
    // Addressed the way the form names its own field: `FormField` puts the visible label on the
    // wrapper, and a label match alone resolves to more than one node inside the dialog.
    await page.locator('[data-field-label="اسم الشركة / المنشأة"] input').fill(JOURNEY_COMPANY.nameAr);
    await page.locator('[data-field-label="الاسم الكامل"] input').fill(JOURNEY_COMPANY.contactName);
    await page.getByRole('button', { name: 'حفظ وفتح الملف' }).click();

    // 5. The dialog commits and the app opens the record it created.
    await expect(page).toHaveURL(/\/companies\/[0-9a-f-]{36}$/, { timeout: 60_000 });
    const createdId = new URL(page.url()).pathname.split('/').pop();
    await expect(page.getByRole('heading', { name: JOURNEY_COMPANY.nameAr })).toBeVisible();
    await settle(page);

    // 6. The company is in PostgreSQL, in this app's workspace, under the id the browser navigated to.
    const row = await findCompanyByNameAr(APP, JOURNEY_COMPANY.nameAr);
    expect(row, `crm.companies holds no row named "${JOURNEY_COMPANY.nameAr}"`).not.toBeNull();
    expect(row.id).toBe(createdId);
    expect(row.workspace_id).toBe(APP.workspaceId);
    expect(row.is_deleted).toBe(false);

    // 7. The same batch created the first opportunity. Quick add exists so a new company is not a
    // dead end in the pipeline, and this is the assertion that says the batch did both.
    expect(await countOpenOpportunitiesForCompany(APP, createdId)).toBe(1);

    // 7b. And the two documents the operator cannot see fail. The contact never appears on the
    // screen after saving, and the audit row is never shown at all, so a batch that wrote the
    // company and silently dropped either one would look identical in the browser.
    const contact = await findContactForCompany(APP, createdId);
    expect(contact, `crm.contacts holds no contact for ${createdId}`).not.toBeNull();
    expect(contact.full_name).toBe(JOURNEY_COMPANY.contactName);
    expect(contact.is_primary).toBe(true);
    expect(contact.workspace_id).toBe(APP.workspaceId);

    const audit = await findAuditLogForEntity(APP, createdId);
    expect(audit, `crm.audit_logs holds no row for ${createdId}`).not.toBeNull();
    expect(audit.action).toBe('quick_add');
    expect(audit.entity).toBe('company');
    expect(audit.workspace_id).toBe(APP.workspaceId);

    // 8. The directory the user goes back to shows the row the database holds.
    await page.goto('/companies');
    await expect(page.getByRole('button', { name: JOURNEY_COMPANY.nameAr }).first()).toBeVisible();
  });
});
