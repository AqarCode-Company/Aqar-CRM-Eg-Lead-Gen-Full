/**
 * The seven screens in English, left to right, and from the keyboard: the heading and the controls
 * are translated, nothing runs off the side, and focus moves into the screen and stays visible.
 */
import { expect, test } from '@playwright/test';
import { APP, WORKSPACE, openScreen, resetWorkspace, sql } from '../lib/growth.mjs';
import { settle } from '../lib/session.mjs';

const ARABIC = /[\u0600-\u06FF]/;
const SCREENS = ['/imports', '/campaigns', '/jobs', '/matching', '/channels', '/social', '/assistant'];

/** Names people typed are shown as they are, in either language. */
const storedNames = async () =>
  (
    await sql(
      `select name_ar as name from crm.companies where workspace_id = $1
       union select listing_name from crm.channel_feeds where workspace_id = $1
       union select display_name from crm.social_accounts where workspace_id = $1`,
      [WORKSPACE],
    )
  ).flatMap(({ name }) => (name ? [name] : []));

test.use({ baseURL: APP.origin });

test.describe('growth-operations in English and from the keyboard', () => {
  test.beforeAll(() => resetWorkspace());

  test('every screen reads left to right and takes the keyboard', async ({ page }) => {
    const names = await storedNames();
    const untranslated = (text) => ARABIC.test(names.reduce((rest, name) => rest.replaceAll(name, ''), text));
    await openScreen(page, SCREENS[0]);
    await page.getByRole('button', { name: /^EN/ }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    for (const path of SCREENS) {
      await test.step(path, async () => {
        await page.goto(path);
        const main = page.locator('#crm-main');
        await expect(main.getByRole('heading', { level: 1 })).toBeVisible();
        await settle(page);
        await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

        const report = await main.evaluate((root) => ({
          heading: root.querySelector('h1').textContent,
          controls: [...root.querySelectorAll('button, label, input, textarea, h2, h3')].flatMap((el) =>
            [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.tagName === 'INPUT' ? null : el.innerText].filter(Boolean),
          ),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }));
        expect.soft(report.heading, `${path} heading`).not.toMatch(ARABIC);
        expect.soft(report.controls.filter(untranslated), `${path} untranslated controls`).toEqual([]);
        expect.soft(report.overflow, `${path} runs off the side`).toBeLessThanOrEqual(0);

        // From the skip link's target, Tab must land on a control of this screen that shows focus.
        await main.evaluate((root) => {
          root.setAttribute('tabindex', '-1');
          root.focus();
        });
        await page.keyboard.press('Tab');
        const focus = await main.evaluate((root) => {
          const el = document.activeElement;
          const style = getComputedStyle(el);
          return {
            inside: root.contains(el) && el !== root,
            shown: el.matches(':focus-visible') && (style.outlineStyle !== 'none' || style.boxShadow !== 'none'),
          };
        });
        expect.soft(focus, `${path} keyboard focus`).toEqual({ inside: true, shown: true });
      });
    }
  });
});
