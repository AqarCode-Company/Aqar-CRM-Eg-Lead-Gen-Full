/**
 * One real journey through the venture-studio ideas flow, on the Next.js runtime.
 *
 *   sign in through the login form -> read the seeded ideas -> create an idea through the dialog ->
 *   move it through its own lifecycle (draft -> submitted) with the button the product shows ->
 *   read the row out of PostgreSQL and watch its status change there.
 *
 * This journey carries something the competitor journey does not: a state transition. The ideas
 * screen is not a list of rows, it is a lifecycle with server-enforced rules, so the assertion that
 * matters is that the transition the user clicked reached the database - not that the card redrew.
 */
import { expect, test } from '@playwright/test';
import { appFor, JOURNEY_IDEA, SEEDED_IDEA } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import { findIdeaByTitle, seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('venture-studio');
test.use({ baseURL: APP.origin });

test.describe('venture-studio ideas journey', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('signs in, creates an idea, submits it, and both writes are in PostgreSQL', async ({ page }) => {
    // 1. Signed out, the route shows the sign-in form.
    await page.goto('/ideas');
    await expect(page.locator('input[type=email]')).toBeVisible();

    // 2. Sign in through the form the product shows.
    await signIn(page, APP);

    // 3. The seeded ideas are on screen: a read through the Next runtime and the real API.
    await expect(page.getByRole('heading', { name: 'الأفكار' })).toBeVisible();
    const seeded = page.locator('.crm-record-item').filter({ hasText: SEEDED_IDEA.title });
    await expect(seeded).toBeVisible();
    await expect(seeded).toContainText(SEEDED_IDEA.status);

    // 4. Create an idea through the dialog. The form names its own fields on the wrapper, which is
    //    the selector the product's own markup gives us.
    await page.getByRole('button', { name: 'فكرة جديدة' }).click();
    await page.locator('[data-field-label="العنوان"] input').fill(JOURNEY_IDEA.title);
    await page.locator('[data-field-label="الملخص"] textarea').fill(JOURNEY_IDEA.summary);
    await page.getByRole('button', { name: 'حفظ', exact: true }).click();

    // 5. The card is on screen, in the first state of the lifecycle.
    const card = page.locator('.crm-record-item').filter({ hasText: JOURNEY_IDEA.title });
    await expect(card).toBeVisible();
    await expect(card).toContainText('مسودة');
    await settle(page);

    // 6. The row is in PostgreSQL, in this app's workspace, as a draft.
    const created = await findIdeaByTitle(APP, JOURNEY_IDEA.title);
    expect(created, `crm.ideas holds no row titled "${JOURNEY_IDEA.title}"`).not.toBeNull();
    expect(created.workspace_id).toBe(APP.workspaceId);
    expect(created.summary).toBe(JOURNEY_IDEA.summary);
    expect(created.status).toBe('draft');

    // 7. Move it one step through the lifecycle, with the button the screen offers.
    await card.getByRole('button', { name: 'إرسال' }).click();
    await expect(card).toContainText('مُرسلة');

    // 8. The transition reached the database, not only the card.
    await expect
      .poll(async () => (await findIdeaByTitle(APP, JOURNEY_IDEA.title))?.status, { timeout: 20_000 })
      .toBe('submitted');

    // 9. And the screen a reload produces agrees with the row it wrote.
    await page.reload();
    await expect(page.locator('.crm-record-item').filter({ hasText: JOURNEY_IDEA.title })).toContainText('مُرسلة');

    // 10. Scoring it from its record leaves a history a person can read: the values the server wrote,
    //     under translated names, with the move above them.
    await page.goto(`/ideas/${created.id}`);
    await page.locator('[data-field-label="الأثر"]').getByRole('combobox').click();
    await page.getByRole('option', { name: '5', exact: true }).click();
    await page.getByRole('button', { name: 'حفظ التقييم' }).click();
    await page.getByRole('tab', { name: /السجل/ }).click();
    const history = page.locator('.crm-record-item li');
    await expect(history.filter({ hasText: 'الأثر: 5' })).toBeVisible();
    await expect(history.filter({ hasText: 'الحالة: من مسودة إلى مُرسلة' })).toBeVisible();
  });
});
