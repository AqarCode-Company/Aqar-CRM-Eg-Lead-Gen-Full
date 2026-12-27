/**
 * Social: plan next month -> write one post -> approve it -> schedule it -> it is on its own day in
 * the account's timezone, and the stored instant is that wall time in Riyadh -> stop it.
 *
 * Nothing is published. The post is always in a future month, no token is stored, and no request to
 * publish or to run the publishing timer may leave the page.
 */
import { expect, test } from '@playwright/test';
import { APP, WORKSPACE, openScreen, resetWorkspace, sql } from '../lib/growth.mjs';

const ACCOUNT = 'e2e-next-growth-social';
const CAPTION = 'نص اختبار الرحلة: أسبوع هادي على البحر.';

test.use({ baseURL: APP.origin });

test.describe('growth-operations social journey', () => {
  test.beforeAll(async () => {
    await resetWorkspace('social_accounts');
    await sql(
      `insert into crm.social_accounts (id, workspace_id, platform, display_name, status, timezone)
       values ($1, $2, 'facebook_page', 'صفحة اختبار الرحلة', 'connected', 'Asia/Riyadh')`,
      [ACCOUNT, WORKSPACE],
    );
  });

  test('schedules a post on the right day in the account timezone, and stops it', async ({ page }) => {
    const published = [];
    page.on('request', (request) => {
      if (/social-(publish|tick)$/.test(request.url())) published.push(request.url());
    });
    await openScreen(page, '/social');
    await page.getByRole('button', { name: 'التقويم', exact: true }).click();
    await page.getByRole('button', { name: 'اعمل خطة الشهر' }).click();
    await expect(page.getByText('خطة الشهر جاهزة، اكتبها دلوقتي.')).toBeVisible();

    // Planned again, the month that exists is opened instead of a refusal with nowhere to go.
    await page.getByRole('button', { name: 'اعمل خطة الشهر' }).click();
    await expect(page.getByText('الشهر ده متخطط بالفعل للحساب ده، وفتحناه لك تحت.')).toBeVisible();

    await page.getByRole('button', { name: 'افتح البوست' }).first().click();
    await page.getByLabel('نص البوست').fill(CAPTION);
    await page.getByRole('button', { name: 'احفظ التعديل' }).click();
    await expect(page.getByText('التعديل اتحفظ.')).toBeVisible();

    await page.getByRole('button', { name: 'طابور الاعتماد' }).click();
    await page.getByRole('button', { name: 'اعتمد', exact: true }).click();
    await expect(page.getByText('البوست اتاعتمد.')).toBeVisible();

    await page.getByRole('button', { name: 'التقويم', exact: true }).click();
    await page.getByRole('button', { name: /صفحة اختبار الرحلة/ }).click();
    await page.getByRole('button', { name: 'جدول النشر' }).click();
    await expect(page.getByText('البوست اتجدول')).toBeVisible();

    const read = async () =>
      (
        await sql(
          `select status, slot_date::text as day, slot_time as time,
                  to_char(scheduled_at at time zone 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') as riyadh
             from crm.social_posts where workspace_id = $1 and caption = $2`,
          [WORKSPACE, CAPTION],
        )
      )[0];
    const post = await read();
    expect(post).toMatchObject({ status: 'scheduled', riyadh: `${post.day} ${post.time}` });
    await expect(page.getByText(`${post.day} · ${post.time}`)).toBeVisible();
    await expect(page.getByText(/^هيتنشر /)).toBeVisible();

    await page.getByRole('button', { name: 'وقف النشر' }).click();
    await expect(page.getByText('النشر اتوقف.')).toBeVisible();
    expect((await read()).status).toBe('rejected');
    expect(published).toEqual([]);
  });
});
