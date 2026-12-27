/**
 * Client onboarding: open a project, start its onboarding, settle steps, add one, and read the rows.
 *
 * Onboarding is a second checklist on the project, so what matters is that it stays apart from the
 * qualification criteria on the same screen, in PostgreSQL as well as in what the reader sees.
 */
import { expect, test } from '@playwright/test';
import { query } from '../lib/crm-sales.mjs';
import { appFor } from '../lib/config.mjs';
import { signIn } from '../lib/session.mjs';
import { findDeliveryProject, seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('delivery-success');
test.use({ baseURL: APP.origin });

const PROJECT = 'تشغيل فندق سيوة';
const KICKOFF = 'اجتماع البداية مع العميل';
const TRAINING = 'تدريب فريق العميل';
const EXTRA = 'تسليم دليل الاستخدام';
const CRITERION = 'توقيع عقد التسليم';

const rows = (projectId, kind) =>
  query(
    `select label, state from crm.delivery_checklist_items
      where workspace_id = $1 and project_id = $2 and kind = $3 order by position`,
    [APP.workspaceId, projectId, kind],
  );

test.describe('delivery-success client onboarding', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('starts from the usual steps, settles them, and keeps the qualification list apart', async ({ page }) => {
    await page.goto('/projects');
    await signIn(page, APP);
    await page.goto('/projects');
    await page.getByRole('button', { name: 'مشروع جديد' }).first().click();
    await page.getByRole('textbox', { name: 'اسم المشروع', exact: true }).fill(PROJECT);
    await page.getByRole('button', { name: 'أنشئ المشروع' }).click();

    const start = page.getByRole('button', { name: 'ابدأ بالخطوات المعتادة' });
    await expect(start).toBeVisible();
    await start.click();
    await expect(page.getByText('خلص 0 من 6')).toBeVisible();
    await expect(start).toHaveCount(0);
    const { id } = await findDeliveryProject(APP, PROJECT);
    const started = await rows(id, 'onboarding');
    expect(started).toHaveLength(6);
    expect(started[0]).toEqual({ label: KICKOFF, state: 'pending' });

    await page.getByRole('listitem').filter({ hasText: KICKOFF }).getByRole('button', { name: 'تمت' }).click();
    await expect(page.getByText('خلص 1 من 6')).toBeVisible();
    await page.getByRole('listitem').filter({ hasText: TRAINING }).getByRole('button', { name: 'مش مطلوبة' }).click();
    await expect(page.getByText('خلص 2 من 6')).toBeVisible();
    await page.getByRole('textbox', { name: 'خطوة التجهيز', exact: true }).fill(EXTRA);
    await page.getByRole('button', { name: 'إضافة خطوة' }).click();
    await expect(page.getByText('خلص 2 من 7')).toBeVisible();

    // A criterion of the handover joins the other list.
    await page.getByRole('textbox', { name: 'البند', exact: true }).fill(CRITERION);
    await page.getByRole('button', { name: 'إضافة بند' }).click();
    await expect(page.getByText('خلص 0 من 1')).toBeVisible();
    expect(await rows(id, 'qualification')).toEqual([{ label: CRITERION, state: 'pending' }]);

    const steps = await rows(id, 'onboarding');
    expect(steps).toHaveLength(7);
    expect(steps[0]).toEqual({ label: KICKOFF, state: 'met' });
    expect(steps[5]).toEqual({ label: TRAINING, state: 'waived' });
    expect(steps[6]).toEqual({ label: EXTRA, state: 'pending' });

    await page.reload();
    await page.getByRole('button', { name: 'افتح' }).first().click();
    await expect(page.getByText('خلص 2 من 7')).toBeVisible();
  });
});
