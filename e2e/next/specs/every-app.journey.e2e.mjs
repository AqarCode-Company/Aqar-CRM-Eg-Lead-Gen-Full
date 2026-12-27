/**
 * Three questions asked of every application in the same way:
 *
 *   - in English, do its screens read left to right, translated, inside the page, by keyboard?
 *   - when the API fails, does the screen say so instead of showing an empty workspace?
 *   - does a second account see nothing of the first one's, even when it has the record's address?
 *
 * CRM & Sales and Growth & Operations have deeper English journeys of their own, so the first
 * question is asked here of the other five.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { query } from '../lib/crm-sales.mjs';
import { signIn, settle, waitForShell } from '../lib/session.mjs';
import { ensureOwnerAccount, seedWorkspace } from '../lib/workspace.mjs';

const ARABIC = /[\u0600-\u06FF]/;
/** What a failed screen says: the server's own reason, or the screen's sentence for it. */
const FAILED = /forced failure|تعذ|مش قادر أقرأ|حصل خطأ/;

/** `table` holds the records the screen at `record` opens by id. */
const SCREENS = {
  'market-research': { english: ['/competitors', '/competitors/import', '/research', '/evidence', '/systems'], list: '/competitors', table: 'crm.competitors', record: '/competitors' },
  'venture-studio': { english: ['/ideas', '/opportunity-discovery'], list: '/ideas', table: 'crm.ideas', record: '/ideas' },
  'commercial-hub': { english: ['/websites', '/websites/pricing', '/proposals', '/market-pricing'], list: '/proposals' },
  'solution-studio': { english: ['/solutions', '/briefs', '/templates'], list: '/solutions' },
  'delivery-success': { english: ['/projects'], list: '/projects' },
  'crm-sales': { list: '/companies', table: 'crm.companies', record: '/companies' },
  'growth-operations': { list: '/matching' },
};

/** The second account. It exists in every application and owns nothing. */
const VISITOR = { workspaceId: 'e2e-next-visitor', email: 'e2e-visitor@aqarcode.test' };

/** The names this workspace holds: the one Arabic an English screen may show, and what no other account may see. */
async function storedNames(app) {
  const rows = await query(
    `select name_ar as name from crm.companies where workspace_id = $1
     union select display_name from crm.competitors where workspace_id = $1
     union select title from crm.ideas where workspace_id = $1`,
    [app.workspaceId],
  );
  return rows.map((row) => row.name).filter((value) => value && value.length > 3);
}

async function open(page, app, account, path) {
  await page.goto(`${app.origin}${path}`);
  await signIn(page, account);
  await page.goto(`${app.origin}${path}`);
  await waitForShell(page);
}

for (const [name, screens] of Object.entries(SCREENS)) {
  const app = appFor(name);
  test.describe(name, () => {
    test.beforeAll(async () => {
      await seedWorkspace(app);
      await ensureOwnerAccount(VISITOR);
    });

    if (screens.english) {
      test('reads left to right in English and takes the keyboard', async ({ page, context }) => {
        await context.addCookies([{ name: 'locale', value: 'en', url: app.origin }]);
        await open(page, app, app, screens.english[0]);
        for (const path of screens.english) {
          await test.step(path, async () => {
            await page.goto(`${app.origin}${path}`);
            const main = page.locator('#crm-main');
            await expect(main.getByRole('heading', { level: 1 })).toBeVisible();
            await settle(page);
            await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
            const report = await main.evaluate((root) => ({
              words: [...root.querySelectorAll('h1, h2, label, button, th, [role=tab]')].map((el) => el.getAttribute('aria-label') ?? el.innerText),
              overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            }));
            const stored = await storedNames(app);
            const untranslated = report.words.filter((text) => ARABIC.test(stored.reduce((rest, value) => rest.replaceAll(value, ''), text)));
            expect.soft(untranslated, `${path} untranslated`).toEqual([]);
            expect.soft(report.overflow, `${path} runs off the side`).toBeLessThanOrEqual(0);

            await main.evaluate((root) => {
              root.setAttribute('tabindex', '-1');
              root.focus();
            });
            await page.keyboard.press('Tab');
            const focused = await main.evaluate((root) => {
              const el = document.activeElement;
              // A screen whose list is empty may hold no control, and Tab then moves past it.
              const controls = root.querySelectorAll('a[href], button:enabled, input:enabled, textarea:enabled, [role=combobox]');
              return controls.length === 0 || (root.contains(el) && el !== root && el.matches(':focus-visible'));
            });
            expect.soft(focused, `${path} keyboard focus`).toBe(true);
          });
        }
      });
    }

    test('says that a screen could not be loaded', async ({ page }) => {
      await open(page, app, app, screens.list);
      await settle(page);
      const healthy = await page.locator('#crm-main').innerText();
      await page.route('**/api/db/**', (route) => {
        // The workspace itself still loads: this is one screen failing, not the whole session.
        if (/"collection":"workspaces"/.test(route.request().postData() ?? '')) return route.continue();
        return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'forced failure' }) });
      });
      await page.reload();
      await expect(page.locator('#crm-main').getByText(FAILED).first()).toBeVisible();
      expect(healthy).not.toBe(await page.locator('#crm-main').innerText());
    });

    test('shows a second account an empty screen, and refuses it the first one\'s record', async ({ page }) => {
      const answers = [];
      page.on('response', async (response) => {
        if (response.url().includes('/api/db/')) answers.push(await response.text().catch(() => ''));
      });
      await open(page, app, VISITOR, screens.list);
      await settle(page);
      if (screens.record) {
        const [record] = await query(`select id from ${screens.table} where workspace_id = $1 order by id limit 1`, [app.workspaceId]);
        await page.goto(`${app.origin}${screens.record}/${record.id}`);
        await settle(page);
      }
      expect(answers.length).toBeGreaterThan(0);
      const stored = await storedNames(app);
      const shown = await page.locator('body').innerText();
      for (const value of stored) {
        expect(shown, 'a stored name is on screen').not.toContain(value);
        expect(answers.some((body) => body.includes(value)), `the API answered with ${value}`).toBe(false);
      }
      expect(answers.join('')).not.toContain(app.workspaceId);
    });
  });
}
