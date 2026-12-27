/**
 * Next.js runtime journey for apps/commercial-hub:
 *   signed out /proposals -> sign in -> compose a proposal -> save it -> approve it internally ->
 *   issue it -> read the row back out of PostgreSQL and assert the number it holds -> open the
 *   client's link in a browser with no account and accept it there.
 *
 * The last step is the point. A screen that shows the proposal it just saved proves the optimistic
 * update; this reads the row from the database the API writes to, so it fails when the write, the
 * approval, the issue or the number does not land.
 */
import pg from 'pg';
import { pgConnectionOptions } from '../../../api/_lib/pgConnectionOptions.js';
import { expect, test } from '@playwright/test';
import { appFor, DATABASE_URL } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import { seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('commercial-hub');
test.use({ baseURL: APP.origin });

test.describe('commercial-hub proposals journey', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('saves, internally approves and issues a proposal persisted in PostgreSQL', async ({ page, browser }) => {
    // A name no earlier run could have used, so the row is unambiguous and the run is repeatable.
    const clientName = `عميل اختبار ${Date.now()}`;

    await page.goto('/proposals');
    await expect(page.locator('input[type=email]')).toBeVisible();

    await signIn(page, APP);
    await page.goto('/proposals');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await settle(page);

    // The composer prices from the published catalogue; the save is the server's decision.
    await page.getByRole('button', { name: 'عرض جديد' }).first().click();
    const clientField = page.getByLabel('اسم العميل');
    await expect(clientField).toBeVisible({ timeout: 30000 });
    await clientField.fill(clientName);
    await page.getByRole('button', { name: 'احفظ المسودة' }).click();

    // The list is read back from the API, not from the form that was just submitted.
    await expect(page.getByText(clientName)).toBeVisible({ timeout: 30000 });

    const db = new pg.Client(pgConnectionOptions(DATABASE_URL));
    await db.connect();
    try {
      let row = null;
      for (let attempt = 0; attempt < 40 && !row; attempt += 1) {
        const { rows } = await db.query(
          'select id, status, reference, total_egp, internal_approved_at from crm.commercial_proposals where workspace_id = $1 and client_name = $2',
          [APP.workspaceId, clientName],
        );
        row = rows[0] ?? null;
        if (!row) await new Promise((resolve) => setTimeout(resolve, 250));
      }
      expect(row, `the proposal "${clientName}" is not in the database`).toBeTruthy();
      expect(row.status).toBe('draft');
      expect(row.reference).toBeNull();
      expect(row.internal_approved_at).toBeNull();
      expect(Number(row.total_egp)).toBeGreaterThan(0);

      // Issuing is intentionally gated: the first action must be internal approval.
      await page.getByRole('button', { name: 'اعتماد داخلي' }).first().click();
      await expect(page.getByRole('button', { name: 'إصدار' }).first()).toBeVisible({ timeout: 30000 });

      let approved = null;
      for (let attempt = 0; attempt < 40 && !approved; attempt += 1) {
        const { rows } = await db.query(
          'select internal_approved_at from crm.commercial_proposals where id = $1',
          [row.id],
        );
        approved = rows[0]?.internal_approved_at ?? null;
        if (!approved) await new Promise((resolve) => setTimeout(resolve, 250));
      }
      expect(approved, 'internal approval was not persisted in PostgreSQL').toBeTruthy();

      await page.getByRole('button', { name: 'إصدار' }).first().click();
      await expect(page.getByText(/CP-\d{8}-[0-9A-F]{6}/)).toBeVisible({ timeout: 30000 });

      let issued = null;
      for (let attempt = 0; attempt < 40 && !issued; attempt += 1) {
        const { rows } = await db.query(
          'select status, reference, issued_at from crm.commercial_proposals where id = $1',
          [row.id],
        );
        if (rows[0]?.status === 'issued') issued = rows[0];
        else await new Promise((resolve) => setTimeout(resolve, 250));
      }
      expect(issued, 'the proposal was never issued in the database').toBeTruthy();
      expect(issued.reference).toMatch(/^CP-\d{8}-[0-9A-F]{6}$/);
      expect(issued.issued_at).toBeTruthy();

      await page.getByRole('button', { name: 'رابط للعميل' }).first().click();
      const address = await page.getByLabel('رابط العميل').inputValue();
      expect(address).toMatch(/\/offer#[A-Za-z0-9_-]{43}$/);

      // A context of its own: no session, no cookie, which is what a client has.
      const client = await browser.newContext({ baseURL: APP.origin });
      try {
        const offer = await client.newPage();
        const sent = [];
        const sidewaysScroll = () =>
          offer.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
        offer.on('request', (request) => sent.push(request.url()));
        // Clients open the link on a phone, so the narrowest supported width is the one to hold.
        await offer.setViewportSize({ width: 320, height: 800 });
        await offer.goto(address);
        await expect(offer.getByText(issued.reference)).toBeVisible({ timeout: 30000 });
        expect(await sidewaysScroll(), 'the open proposal scrolls sideways at 320').toBe(0);
        await offer.getByLabel('اسمك').fill('منى');
        await offer.getByRole('button', { name: 'أوافق على العرض' }).click();
        await expect(offer.getByText(/تمت الموافقة على العرض/)).toBeVisible({ timeout: 30000 });
        expect(await sidewaysScroll(), 'the decided proposal scrolls sideways at 320').toBe(0);
        const secret = address.split('#')[1];
        expect(sent.filter((url) => url.includes(secret)), 'the secret was sent in an address').toEqual([]);
      } finally {
        await client.close();
      }
      const { rows: [decided] } = await db.query(
        'select status, decided_by_client_name from crm.commercial_proposals where id = $1', [row.id]);
      expect(decided).toEqual({ status: 'accepted', decided_by_client_name: 'منى' });
    } finally {
      await db.end();
    }
  });
});
