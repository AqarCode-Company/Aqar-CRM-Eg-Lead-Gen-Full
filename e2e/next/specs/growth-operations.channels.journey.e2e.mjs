/**
 * Channels: add a listing -> a booked night on it -> the calendar shows that night as taken, counted
 * from the property's own day.
 *
 * The night is written to the database, because reading it from a channel would mean calling one:
 * the API refuses a local address for a feed, and the seeded feeds point at Booking, Airbnb and
 * Expedia, so this journey never presses sync on them. The one sync it does press is on an address
 * under `.invalid`, which no resolver answers.
 */
import { expect, test } from '@playwright/test';
import { APP, WORKSPACE, openScreen, resetWorkspace, sql } from '../lib/growth.mjs';

const LISTING = 'جناح اختبار الرحلة';

/** The day it is in the workspace's timezone, some days from now. */
const riyadhDay = (ahead) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(Date.now() + ahead * 86_400_000);

test.use({ baseURL: APP.origin });

test.describe('growth-operations channels journey', () => {
  test.beforeAll(() => resetWorkspace());

  test('adds a listing and shows its booked night on the calendar', async ({ page }) => {
    await openScreen(page, '/channels');
    await page.getByRole('button', { name: 'إضافة فيد' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('اسم الإعلان / الوحدة').fill(LISTING);
    await dialog.getByLabel('عنوان الكالندر (iCal)').fill('https://calendar.invalid/journey.ics');
    await dialog.getByRole('button', { name: 'حفظ' }).click();
    await expect(dialog).toHaveCount(0);

    const [feed] = await sql('select id, last_synced_at from crm.channel_feeds where workspace_id = $1 and listing_name = $2', [WORKSPACE, LISTING]);
    expect(feed.last_synced_at).toBeNull();
    const booked = riyadhDay(3);
    // Yesterday and a night past the four weeks shown are held too, and are not counted here.
    for (const night of [booked, riyadhDay(-1), riyadhDay(40)]) {
      await sql("insert into crm.channel_feed_nights (feed_id, workspace_id, night, source) values ($1, $2, $3, 'manual')", [feed.id, WORKSPACE, night]);
    }

    await page.reload();
    const row = page.getByRole('row').filter({ hasText: LISTING });
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTitle(`${booked} · محجوز`)).toBeVisible();
    await expect(page.getByTitle(/ · محجوز$/)).toHaveCount(1);
    await expect(page.getByTitle(/ · (محجوز|فاضي)$/).first()).toHaveAttribute('title', new RegExp(`^${riyadhDay(0)}`));
    await expect(page.getByText('1 / 28')).toBeVisible();

    await row.getByRole('button', { name: 'مزامنة' }).click();
    await expect(page.getByText('المزامنة فشلت: مقدرناش نوصل لعنوان الكالندر.')).toBeVisible();
    await expect(page.getByTitle(`${booked} · محجوز`)).toBeVisible();
  });
});
