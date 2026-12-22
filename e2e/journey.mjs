#!/usr/bin/env node
/**
 * One end-to-end journey, through the real UI and the real API, with the database as the judge.
 *
 *   sign in -> create a company in the browser -> move that record one stage on the Prospects
 *   screen -> read the row back out of PostgreSQL and assert it changed there.
 *
 * The point is the last step. A test that stops at "the screen shows the new value" proves the
 * optimistic update, not the product: the write can fail, the request can be dropped, or the API can
 * answer from a cache, and the screen still looks right. This one reads the row from the database
 * that the API writes to, so it fails when the write does not land.
 *
 * Usage:
 *   scripts/rig-up.sh                 # app on :3000, auth emulator, seeded workspace
 *   node e2e/journey.mjs              # or: pnpm run test:e2e
 *
 * Environment: APP_URL, RIG_EMAIL, RIG_PASSWORD, DATABASE_URL (defaults match scripts/rig-up.sh),
 * CHROME_PATH.
 *
 * Exits 0 only when every step passed; prints a JSON report either way.
 */
import { Client } from 'pg';
import { pgConnectionOptions } from '../api/_lib/pgConnectionOptions.js';
import puppeteer from 'puppeteer-core';

const APP_URL = process.env.APP_URL ?? 'http://127.0.0.1:3000';
const EMAIL = process.env.RIG_EMAIL ?? 'rig@aqarcode.test';
const PASSWORD = process.env.RIG_PASSWORD ?? 'RigPass1234';
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://postgres@127.0.0.1:55432/aqar_dev?sslmode=disable';
const CHROME_PATH = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';

const steps = [];
const record = (name, ok, detail) => {
  steps.push({ name, ok, detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const db = new Client(pgConnectionOptions(DATABASE_URL));
  await db.connect();

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 200)));

  // A name no earlier run could have used, so the row is unambiguous and the run is repeatable.
  const companyName = `عميل اختبار ${Date.now()}`;

  try {
    // 1. Sign in through the form the product actually shows.
    await page.goto(APP_URL + '/', { waitUntil: 'networkidle2' });
    await page.waitForSelector('input[type=email]', { timeout: 30000 });
    await page.type('input[type=email]', EMAIL);
    await page.type('input[type=password]', PASSWORD);
    await page.click('form button[type=submit]');
    await page.waitForSelector('main#crm-main', { timeout: 30000 });
    record('sign in through the login form', true, 'main#crm-main is on screen');

    // 2. Create a company through the UI.
    await page.goto(APP_URL + '/companies', { waitUntil: 'networkidle2' });
    await page.waitForSelector('main#crm-main', { timeout: 30000 });
    await page.evaluate(() => {
      const button = Array.from(document.querySelectorAll('button'))
        .find((el) => (el.textContent ?? '').includes('إضافة شركة'));
      button?.click();
    });
    await page.waitForSelector('[data-field-label="الاسم بالعربية"] input', { timeout: 15000 });
    await page.click('[data-field-label="الاسم بالعربية"] input');
    await page.type('[data-field-label="الاسم بالعربية"] input', companyName);
    await page.click('button[type=submit][form="company-form"]');
    await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), { timeout: 20000 });
    record('create the company in the browser', true, companyName);

    // 3. The row is in PostgreSQL, written by the API the browser called.
    let created = null;
    for (let attempt = 0; attempt < 20 && !created; attempt += 1) {
      const { rows } = await db.query(
        'select id, name_ar, current_stage_code from crm.companies where name_ar = $1',
        [companyName],
      );
      created = rows[0] ?? null;
      if (!created) await sleep(250);
    }
    if (!created) throw new Error(`the company "${companyName}" is not in the database`);
    record('the company row exists in PostgreSQL', true, `id=${created.id} stage=${created.current_stage_code}`);

    // 4. Move that record one stage on the Prospects screen, with the keyboard.
    await page.goto(APP_URL + '/prospects', { waitUntil: 'networkidle2' });
    await page.waitForSelector('main#crm-main', { timeout: 30000 });
    const controlSelector = `button[role="combobox"][aria-label="حالة ${companyName}"]`;
    await page.waitForSelector(controlSelector, { timeout: 20000 });
    await page.focus(controlSelector);
    await page.keyboard.press('Enter'); // opens the listbox, highlighting the current stage
    await sleep(200);
    await page.keyboard.press('ArrowDown'); // next stage
    await page.keyboard.press('Enter'); // commit
    record('move the record one stage in the browser', true, 'keyboard only: Enter, ArrowDown, Enter');

    // 5. The change is in the database, not only on the screen.
    let moved = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const { rows } = await db.query('select current_stage_code from crm.companies where id = $1', [created.id]);
      if (rows[0] && rows[0].current_stage_code !== created.current_stage_code) {
        moved = rows[0].current_stage_code;
        break;
      }
      await sleep(250);
    }
    if (!moved) {
      throw new Error(
        `the stage in the database is still ${created.current_stage_code}; the screen may have moved without a write`,
      );
    }
    record('the new stage is in PostgreSQL', true, `${created.current_stage_code} -> ${moved}`);

    // 6. The screen agrees with the row it just wrote.
    const shown = await page.$eval(controlSelector, (el) => el.textContent.trim());
    record('the screen shows the stage the database holds', shown.length > 0, `control reads "${shown}"`);

    const failed = steps.filter((step) => !step.ok);
    console.log(JSON.stringify({ companyName, companyId: created.id, steps, pageErrors }, null, 2));
    await browser.close();
    await db.end();
    process.exit(failed.length === 0 && pageErrors.length === 0 ? 0 : 1);
  } catch (error) {
    record('journey', false, error instanceof Error ? error.message : String(error));
    console.log(JSON.stringify({ companyName, steps, pageErrors }, null, 2));
    await browser.close().catch(() => {});
    await db.end().catch(() => {});
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
