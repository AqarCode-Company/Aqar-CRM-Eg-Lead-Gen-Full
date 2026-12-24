/**
 * One real journey through Solution Studio, on the Next.js runtime.
 *
 *   sign in -> create a solution brief through the screen -> open it -> add a requirement and a
 *   risk against it -> read all three rows out of PostgreSQL.
 *
 * Solution Studio has no legacy route, so there is no migrated screen to compare against: the only
 * thing that can make this app real is the chain of writes it performs and the rows those writes
 * leave behind. That is what this asserts - not that a card redrew, but that the brief, its
 * requirement and its risk are in `crm.solution_briefs`, `crm.solution_requirements` and
 * `crm.solution_risks`, in this app's workspace, with the values the form was given.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import {
  findSolutionBriefByTitle,
  findSolutionRequirement,
  findSolutionRisk,
  seedWorkspace,
} from '../lib/workspace.mjs';

const APP = appFor('solution-studio');
test.use({ baseURL: APP.origin });

const BRIEF = {
  title: 'تشغيل فندق دهاب',
  problem: 'التسليم بيتم على واتساب ومفيش سجل واحد للحالة.',
};
const REQUIREMENT = 'قائمة تحقق لكل مرحلة تسليم.';
const RISK = 'مالك الفندق مش متاح في أسبوع الإطلاق.';

test.describe('solution-studio brief journey', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('signs in, creates a brief with a requirement and a risk, and all three rows are in PostgreSQL', async ({ page }) => {
    // 1. Signed out, the route shows the sign-in form.
    await page.goto('/briefs');
    await expect(page.locator('input[type=email]')).toBeVisible();

    // 2. Sign in through the form the product shows.
    await signIn(page, APP);
    // The login route lands on the app home; return to the requested workspace screen.
    await page.goto('/briefs');

    // 3. The screen is the brief workspace, on the workspace this session owns.
    await expect(page.getByRole('heading', { name: 'موجزات الحلول' })).toBeVisible();

    // 4. Create a brief with what the form offers.
    await page.locator('input[aria-label="عنوان الموجز"]').fill(BRIEF.title);
    await page.locator('input[aria-label="المشكلة"]').fill(BRIEF.problem);
    await page.getByRole('button', { name: 'أنشئ الموجز' }).click();

    // 5. The row is in PostgreSQL, in this app's workspace, as a draft.
    await expect
      .poll(async () => (await findSolutionBriefByTitle(APP, BRIEF.title))?.status, { timeout: 20_000 })
      .toBe('draft');
    const brief = await findSolutionBriefByTitle(APP, BRIEF.title);
    expect(brief.workspace_id).toBe(APP.workspaceId);
    expect(brief.problem).toBe(BRIEF.problem);

    // 6. Open the brief the screen just created. The create leaves it open, so the requirement form
    //    is already on the page; if it is not, open it the way a reader would.
    const requirementField = page.locator('input[aria-label="المتطلب"]');
    if (!(await requirementField.isVisible())) {
      await page.getByRole('button', { name: 'افتح' }).first().click();
    }

    // 7. A requirement against it.
    await requirementField.fill(REQUIREMENT);
    await page.getByRole('button', { name: 'أضف متطلب' }).click();
    await expect
      .poll(async () => (await findSolutionRequirement(APP, brief.id, REQUIREMENT))?.priority, { timeout: 20_000 })
      .toBe('should');
    const requirement = await findSolutionRequirement(APP, brief.id, REQUIREMENT);
    expect(requirement.workspace_id).toBe(APP.workspaceId);
    expect(requirement.kind).toBe('functional');

    // 8. A risk against the same brief.
    await page.locator('input[aria-label="الخطر"]').fill(RISK);
    await page.getByRole('button', { name: 'أضف خطر' }).click();
    await expect
      .poll(async () => (await findSolutionRisk(APP, brief.id, RISK))?.severity, { timeout: 20_000 })
      .toBe('medium');
    const risk = await findSolutionRisk(APP, brief.id, RISK);
    expect(risk.workspace_id).toBe(APP.workspaceId);
    expect(risk.brief_id).toBe(brief.id);

    // 9. And a reload shows what the rows say, so the screen reads the database rather than a
    //    client-side copy of what it just wrote.
    await settle(page);
    await page.reload();
    await expect(page.getByText(BRIEF.title)).toBeVisible();
  });
});
