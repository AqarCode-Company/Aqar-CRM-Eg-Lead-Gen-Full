/**
 * The monitoring screens of growth-operations, against the real API and PostgreSQL.
 *
 *   /workflows: start a workflow, reload, find it in the list, pause it, cancel it, find it under cancelled.
 *   /workflows, second tab: a calendar that failed to sync, with its reason and its next try.
 *   /reports:   the outgoing queue shows a failed message with its reason. Nothing is sent.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn } from '../lib/session.mjs';
import { seedFailedCalendar, seedFailedMessage, seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('growth-operations');
test.use({ baseURL: APP.origin });
const run = Date.now();
const TITLE = `تحقق من الطلب ${run}`;

test.beforeAll(async () => {
  await seedWorkspace(APP);
});

test('a started workflow is still there after a reload, and can be paused and cancelled', async ({ page }) => {
  await page.goto('/workflows');
  await signIn(page, APP);
  // This app signs in on its own route and lands on its home page.
  await page.waitForURL((url) => !url.pathname.startsWith('/sign-in'));
  await page.goto('/workflows');
  const title = page.locator('[data-field-label="عنوان سير العمل"]').getByRole('textbox');
  const seed = page.getByRole('button', { name: 'إنشاء قالب التحقق' });
  await expect(title.or(seed)).toBeVisible();
  if (await seed.isVisible()) await seed.click();
  await title.fill(TITLE);
  await page.getByRole('button', { name: 'ابدأ', exact: true }).click();
  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: `افتح: ${TITLE}` }).click();
  await page.getByRole('button', { name: 'إيقاف مؤقت' }).click();
  await expect(page.getByText('متوقف مؤقتًا')).toBeVisible();
  await page.getByRole('button', { name: 'استكمال' }).click();
  await page.getByRole('button', { name: 'إلغاء سير العمل' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'إلغاء سير العمل' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.getByRole('button', { name: 'رجوع للقائمة' }).click();
  await expect(page.getByText(TITLE)).toHaveCount(0);
  await page.getByText('الملغي', { exact: true }).click();
  await expect(page.getByText(TITLE)).toBeVisible();
});

test('the outgoing messages tab says why a message failed', async ({ page }) => {
  const address = `failed-${run}@example.invalid`;
  await seedFailedMessage(APP, { id: `journey-${run}`, address, error: 'Mailbox full' });
  await page.goto('/reports');
  await signIn(page, APP);
  // This app signs in on its own route and lands on its home page.
  await page.waitForURL((url) => !url.pathname.startsWith('/sign-in'));
  await page.goto('/reports');
  await page.getByText('الرسايل الطالعة', { exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: address });
  await expect(row).toContainText('فشلت');
  await expect(row).toContainText('Mailbox full');
});

test('the automatic work tab says which calendar failed, why, and when it is tried again', async ({ page }) => {
  const name = `تقويم ${run}`;
  await seedFailedCalendar(APP, { id: `calendar-${run}`, name, error: 'HTTP 404' });
  await page.goto('/workflows');
  await signIn(page, APP);
  await page.waitForURL((url) => !url.pathname.startsWith('/sign-in'));
  await page.goto('/workflows');
  await page.getByText('الشغل التلقائي', { exact: true }).click();
  const problem = page.getByRole('region', { name: 'اللي فشل' }).getByRole('listitem').filter({ hasText: name });
  await expect(problem).toContainText('HTTP 404');
  await expect(problem).toContainText('هيتجرب تاني لوحده');
});
