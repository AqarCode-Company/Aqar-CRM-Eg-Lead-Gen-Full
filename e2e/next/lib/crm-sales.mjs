/**
 * What the crm-sales screen journeys share: a parameterised read of the throwaway database, the
 * shared Select driven the way a person drives it, and one failed API answer on demand.
 */
import { expect } from '@playwright/test';
import pg from 'pg';
import { pgConnectionOptions } from '../../../api/_lib/pgConnectionOptions.js';
import { DATABASE_URL } from './config.mjs';
import { signIn, waitForShell } from './session.mjs';

/** The two seeded hotels the journeys work on: the seed gives pipeline stages to that sector only. */
export const HOTEL = 'فندق أزور بلو الغردقة';
export const OTHER_HOTEL = 'فندق كليوباترا ريزيدنس';

/** Run one statement and return its rows. Always pass the workspace id as a parameter. */
export async function query(sql, params) {
  const client = new pg.Client(pgConnectionOptions(DATABASE_URL));
  await client.connect();
  try {
    return (await client.query(sql, params)).rows;
  } finally {
    await client.end();
  }
}

export async function companyIdByName(app, nameAr) {
  const [row] = await query('select id from crm.companies where workspace_id = $1 and name_ar = $2', [
    app.workspaceId,
    nameAr,
  ]);
  expect(row, `the seed holds no company named "${nameAr}"`).toBeTruthy();
  return row.id;
}

/** Open a route signed out, sign in through the form it shows, and land back on that route. */
export async function openSignedIn(page, app, path) {
  await page.goto(path);
  await signIn(page, app);
  await page.goto(path);
  await waitForShell(page);
}

/** The shared Select is a button that opens a listbox, so `selectOption` does not apply to it. */
export async function choose(page, combobox, option) {
  await combobox.click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** A form field, by the visible label `FormField` puts on its wrapper. */
export function field(page, label) {
  return page.locator(`[data-field-label="${label}"]`);
}

/** Pick a day in the shared date picker: `offset` days after the browser's today. */
export async function pickDay(page, label, offset) {
  const { day, monthsAhead, iso } = await page.evaluate((days) => {
    const today = new Date();
    const target = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
    const pad = (value) => String(value).padStart(2, '0');
    return {
      day: target.getDate(),
      monthsAhead:
        (target.getFullYear() - today.getFullYear()) * 12 + target.getMonth() - today.getMonth(),
      iso: `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}`,
    };
  }, offset);
  const trigger = field(page, label).getByRole('button').first();
  await trigger.click();
  // The calendar opens at the end of the body. Days are looked up inside it only: a page number
  // behind the dialog can carry the same name as a day, such as "1".
  const nextMonth = page.getByRole('button', { name: /^(الشهر التالي|Next month)$/ });
  const calendar = page.locator('body > div').filter({ has: nextMonth }).last();
  for (let step = 0; step < monthsAhead; step += 1) {
    await nextMonth.click();
  }
  // The grid pads with the neighbouring months. An early day appears first in its own month, a late
  // one last, so the padding never wins.
  const cells = calendar.getByRole('button', { name: String(day), exact: true });
  await (day <= 15 ? cells.first() : cells.last()).click();
  await expect(trigger).toContainText(iso);
  return iso;
}

/** Answer one API action with a 500 until the returned function is called. */
export async function failAction(page, action) {
  const pattern = `**/api/db/${action}`;
  await page.route(pattern, (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'forced failure' }) }),
  );
  return () => page.unroute(pattern);
}
