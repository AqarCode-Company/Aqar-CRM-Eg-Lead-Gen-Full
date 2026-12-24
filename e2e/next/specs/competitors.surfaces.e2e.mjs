/**
 * The four read surfaces that had only mocked unit tests, each tied to PostgreSQL.
 *
 * The directory and the detail route already have a journey. Settings, insights, intelligence and
 * compare had component tests with a stubbed service, which prove the component renders whatever it
 * is handed and nothing about what the product reads. Each test here signs in, opens the route, and
 * compares one number - or the set of names - on screen against the same rows read straight out of
 * the database. A route that renders a placeholder, a stale cache or a hard-coded zero fails.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import {
  readMarketResearchFacts,
  seedMarketIntelligence,
  seedWorkspace,
} from '../lib/workspace.mjs';

const APP = appFor('market-research');
test.use({ baseURL: APP.origin });

test.describe('market-research read surfaces agree with PostgreSQL', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
    await seedMarketIntelligence(APP);
  });

  test('settings counts the directory the database holds', async ({ page }) => {
    await page.goto('/competitors/settings');
    await signIn(page, APP);
    const facts = await readMarketResearchFacts(APP);
    await settle(page);

    // The first figure in the settings summary is the directory size, not the review queue.
    await expect(page.locator('.crm-panel dl dd').first()).toHaveText(String(facts.competitors));
  });

  test('insights counts the competitors nobody has verified', async ({ page }) => {
    await page.goto('/competitors/insights');
    await signIn(page, APP);
    const facts = await readMarketResearchFacts(APP);
    await settle(page);

    // The seed leaves every competitor unverified, so this is a real number rather than a zero.
    const card = page.locator('.crm-stat').filter({ hasText: 'منافسون بلا تحقق' });
    await expect(card.locator('.crm-stat-value')).toHaveText(String(facts.unverified));
  });

  test('intelligence counts the open needs and the recorded pains', async ({ page }) => {
    await page.goto('/competitors/intelligence');
    await signIn(page, APP);
    const facts = await readMarketResearchFacts(APP);
    await settle(page);

    // Seeded above, so these are counts of rows that exist rather than two zeros agreeing.
    expect(facts.open_needs, 'the harness seeds one open need').toBeGreaterThan(0);
    expect(facts.pains, 'the harness seeds one recorded pain').toBeGreaterThan(0);
    await expect(
      page.locator('.crm-stat').filter({ hasText: 'احتياجات مفتوحة' }).locator('.crm-stat-value'),
    ).toHaveText(String(facts.open_needs));
    await expect(
      page.locator('.crm-stat').filter({ hasText: 'آلام مسجلة' }).locator('.crm-stat-value'),
    ).toHaveText(String(facts.pains));
  });

  test('compare builds its columns from the rows it was asked to compare', async ({ page }) => {
    await page.goto('/competitors/compare');
    await signIn(page, APP);
    const facts = await readMarketResearchFacts(APP);
    expect(facts.names.length, 'the seed writes two competitors').toBeGreaterThanOrEqual(2);

    const chosen = facts.names.slice(0, 2);
    for (const name of chosen) {
      await page.getByRole('checkbox', { name }).check();
    }
    await page.getByRole('button', { name: 'قارن' }).click();

    // One column per compared competitor, after the attribute column, and the header names are the
    // display names the database holds - not a label the screen invented.
    const headers = page.locator('table thead th');
    await expect(headers).toHaveCount(chosen.length + 1);
    const rendered = (await headers.allInnerTexts()).slice(1).map((text) => text.split('\n')[0].trim());
    expect(rendered.sort()).toEqual([...chosen].sort());
  });
});
