/**
 * What the Growth & Operations screen journeys share: opening a screen as the seeded owner, and
 * reading or clearing this workspace's rows directly.
 *
 * The seed resets companies, feeds and the CRM rows. Campaigns, jobs, imports, social posts, work
 * posts and the assistant's rows are not its job, so each journey clears the ones it writes before
 * it starts and a second run begins from the same place as the first.
 */
import { expect } from '@playwright/test';
import pg from 'pg';
import { pgConnectionOptions } from '../../../api/_lib/pgConnectionOptions.js';
import { DATABASE_URL, appFor } from './config.mjs';
import { settle, signIn } from './session.mjs';
import { seedWorkspace, setJourneyWorkspaceProfile } from './workspace.mjs';

export const APP = appFor('growth-operations');
export const WORKSPACE = APP.workspaceId;

/** Run one statement against the throwaway database and return its rows. */
export async function sql(text, params = []) {
  const client = new pg.Client(pgConnectionOptions(DATABASE_URL));
  await client.connect();
  try {
    return (await client.query(text, params)).rows;
  } finally {
    await client.end();
  }
}

/** Reset the workspace, put it on Riyadh time, and clear the tables a journey writes. */
export async function resetWorkspace(...tables) {
  await seedWorkspace(APP);
  await setJourneyWorkspaceProfile(APP);
  for (const table of tables) await sql(`delete from crm.${table} where workspace_id = $1`, [WORKSPACE]);
}

/** Open a screen signed in, and wait for its own content. */
export async function openScreen(page, path) {
  await page.goto(path);
  await signIn(page, APP);
  // Signing in always lands on the app's first screen, whatever was asked for.
  await page.waitForURL((url) => url.pathname !== '/sign-in');
  await page.goto(path);
  await expect(page.locator('#crm-main')).toBeVisible();
  await settle(page);
}

/** Pick an option of the shared Select, which is a button and a list rather than a native control. */
export async function choose(page, combobox, option) {
  await combobox.click();
  await page.getByRole('option', { name: option, exact: true }).click();
}
