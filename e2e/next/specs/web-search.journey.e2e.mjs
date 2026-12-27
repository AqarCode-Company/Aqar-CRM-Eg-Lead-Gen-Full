/**
 * A study with a page the web search found. The search itself needs the provider's key, which no test
 * run holds, so the page is written the way a run writes it; the journey is what the person meets: the
 * card says the search is not connected, the page can still be kept, and it lands in the library.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn } from '../lib/session.mjs';
import { findEvidenceSource, seedWebResult, seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('market-research');
const run = Date.now();
const PAGE = `https://rival.example/web-search-${run}`;
test.use({ baseURL: APP.origin });

test('a page found on the web becomes a source only when a person keeps it', async ({ page }) => {
  await seedWorkspace(APP);
  const projectId = `web-study-${run}`;
  await seedWebResult(APP, { projectId, resultId: `web-result-${run}`, url: PAGE, title: 'أسعار المنافس' });
  expect(await findEvidenceSource(APP, PAGE)).toBeNull();

  await page.goto(`/research/${projectId}`);
  await signIn(page, APP);
  await expect(page.getByRole('heading', { name: 'لقينا إيه في النت' })).toBeVisible();
  await expect(page.getByText('بحث النت لسه مش متوصل', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'احتفظ بيه: أسعار المنافس' }).click();
  await expect(page.getByRole('link', { name: 'أسعار المنافس' })).toBeHidden();

  expect(await findEvidenceSource(APP, PAGE)).toMatchObject({ title: 'أسعار المنافس', source_type: 'product_page' });
});
