/**
 * A competitor's price page moved since a person last looked. The mark is written here the way the
 * nightly read writes it; the journey is what the person meets: the price is marked on the competitor,
 * the library shows what left the page and what came, and "I checked it" settles it in PostgreSQL.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn } from '../lib/session.mjs';
import { findPriceObservation, seedChangedPricePage, seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('market-research');
const PAGE = 'https://rival.example/prices';
test.use({ baseURL: APP.origin });

test('a price page that changed waits for a person, who settles it', async ({ page }) => {
  await seedWorkspace(APP);
  const price = `${APP.workspaceId}-page-change`;
  const id = await seedChangedPricePage(APP, { id: price, url: PAGE, before: ['12000 EGP', '5%'], now: ['14500 EGP', '5%'] });

  await page.goto(`/competitors/${id}`);
  await signIn(page, APP);
  await page.getByText('الخدمات والأسعار').click();
  await page.getByRole('link', { name: 'صفحته اتغيرت' }).click();

  await expect(page.getByText('14,500 EGP')).toBeVisible();
  await expect(page.getByText('12,000 EGP')).toBeVisible();
  await page.getByRole('button', { name: 'راجعته' }).click();
  await expect(page.getByRole('heading', { name: 'صفحات اتغيرت' })).toBeHidden();

  const row = await findPriceObservation(APP, price);
  expect(row.page_changed_at).toBeNull();
  expect(row.page_figures).toEqual(['14500 EGP', '5%']);
  expect(Number(row.amount_min)).toBe(12000);
});
