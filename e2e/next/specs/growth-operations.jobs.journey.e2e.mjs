/**
 * Jobs: queue a run over the companies' sites -> it waits -> run it -> it finishes. A second run is
 * stopped before it starts.
 *
 * Every seeded site is under `.example`, a name reserved to never exist, so the run reads no real
 * website. The API counts a site it could not read as a finished item with no proposal.
 */
import { expect, test } from '@playwright/test';
import { APP, WORKSPACE, openScreen, resetWorkspace, sql } from '../lib/growth.mjs';

const jobs = () =>
  sql('select status, total, done, failed, proposals from crm.jobs where workspace_id = $1 order by created_at', [WORKSPACE]);

test.use({ baseURL: APP.origin });

test.describe('growth-operations jobs journey', () => {
  test.beforeAll(async () => {
    await resetWorkspace('jobs');
    const real = await sql(
      "select website from crm.companies where workspace_id = $1 and website is not null and website !~ '^https?://[a-z0-9.-]+\\.example(/|$)'",
      [WORKSPACE],
    );
    expect(real, 'this journey must never read a real website').toEqual([]);
  });

  test('queues a run, works it to the end, and stops another', async ({ page }) => {
    await openScreen(page, '/jobs');
    await expect(page.getByText('لا توجد مهام بعد.')).toBeVisible();
    await page.getByRole('button', { name: 'ابدأ استخراجاً' }).click();
    await expect(page.getByRole('heading', { name: 'في الانتظار' })).toBeVisible();
    const [queued] = await jobs();
    expect(queued).toMatchObject({ status: 'queued', done: 0 });
    expect(queued.total).toBeGreaterThan(0);

    await page.getByRole('button', { name: 'شغّل الدفعة التالية' }).click();
    await expect(page.getByRole('heading', { name: 'انتهت' })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('button', { name: 'شغّل الدفعة التالية' })).toBeDisabled();
    expect(await jobs()).toEqual([{ status: 'done', total: queued.total, done: queued.total, failed: 0, proposals: 0 }]);

    await page.getByRole('button', { name: 'ابدأ استخراجاً' }).click();
    await expect(page.getByRole('heading', { name: 'في الانتظار' })).toBeVisible();
    await page.getByRole('button', { name: 'إيقاف', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'متوقفة' })).toBeVisible();
    expect((await jobs())[1]).toMatchObject({ status: 'stopped', done: 0 });
  });
});
