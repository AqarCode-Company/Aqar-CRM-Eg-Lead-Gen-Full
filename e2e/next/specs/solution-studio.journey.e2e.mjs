/**
 * One real journey through Solution Studio, on the Next.js runtime.
 *
 *   sign in -> create a solution through the screen -> edit its brief -> move its status ->
 *   add a requirement and a risk against it -> read every row out of PostgreSQL.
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
const EDITED_PROBLEM = 'التسليم بيتم على واتساب، ومفيش سجل واحد للحالة، وكل مرحلة ليها مسؤول.';
const REQUIREMENT = 'قائمة تحقق لكل مرحلة تسليم.';
const RISK = 'مالك الفندق مش متاح في أسبوع الإطلاق.';

test.describe('solution-studio brief journey', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('signs in, creates a solution, edits it, moves it to review and records a requirement and a risk', async ({ page }) => {
    // 1. Signed out, the route shows the sign-in form.
    await page.goto('/solutions');
    await expect(page.locator('input[type=email]')).toBeVisible();

    // 2. Sign in through the form the product shows.
    await signIn(page, APP);
    // The login route lands on the app home; return to the requested workspace screen.
    await page.goto('/solutions');

    // 3. The screen is the solution workspace, on the workspace this session owns.
    await expect(page.getByRole('heading', { name: 'الحلول', exact: true })).toBeVisible();

    // 4. Create a solution with what the form offers.
    // FormField draws a required field's asterisk inside the <label>, so Playwright's getByLabel
    // compares against "عنوان الحل*" and an exact match cannot succeed. The accessible name is the
    // label text alone, which is what getByRole reads. The delivery-success journey documents the
    // same trap.
    await page.getByRole('textbox', { name: 'عنوان الحل', exact: true }).fill(BRIEF.title);
    await page.getByLabel('المشكلة اللي بيحلها', { exact: true }).fill(BRIEF.problem);
    await page.getByRole('button', { name: 'أنشئ الحل' }).click();

    // 5. The row is in PostgreSQL, in this app's workspace, as a draft.
    await expect
      .poll(async () => (await findSolutionBriefByTitle(APP, BRIEF.title))?.status, { timeout: 20_000 })
      .toBe('draft');
    const brief = await findSolutionBriefByTitle(APP, BRIEF.title);
    expect(brief.workspace_id).toBe(APP.workspaceId);
    expect(brief.problem).toBe(BRIEF.problem);

    // 6. The create opened the solution at its own route, which read it back from the database.
    await expect(page.getByRole('heading', { name: BRIEF.title, exact: true })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/solutions/${brief.id}$`));

    // 7. Editing the brief writes the new text, and the screen shows what came back.
    await page.getByLabel('المشكلة', { exact: true }).fill(EDITED_PROBLEM);
    await page.getByRole('button', { name: 'احفظ الموجز' }).click();
    await expect
      .poll(async () => (await findSolutionBriefByTitle(APP, BRIEF.title))?.problem, { timeout: 20_000 })
      .toBe(EDITED_PROBLEM);
    await expect(page.getByLabel('المشكلة', { exact: true })).toHaveValue(EDITED_PROBLEM);

    // 8. A status move the domain allows, written to the row.
    await page.getByRole('button', { name: 'ابعت للمراجعة' }).click();
    await expect
      .poll(async () => (await findSolutionBriefByTitle(APP, BRIEF.title))?.status, { timeout: 20_000 })
      .toBe('review');

    // 9. A requirement against it.
    await page.getByLabel('المتطلب', { exact: true }).fill(REQUIREMENT);
    await page.getByRole('button', { name: 'أضف متطلب' }).click();
    await expect
      .poll(async () => (await findSolutionRequirement(APP, brief.id, REQUIREMENT))?.priority, { timeout: 20_000 })
      .toBe('should');
    const requirement = await findSolutionRequirement(APP, brief.id, REQUIREMENT);
    expect(requirement.workspace_id).toBe(APP.workspaceId);
    expect(requirement.kind).toBe('functional');

    // 10. A risk against the same solution.
    await page.getByLabel('الخطر', { exact: true }).fill(RISK);
    await page.getByRole('button', { name: 'أضف خطر' }).click();
    await expect
      .poll(async () => (await findSolutionRisk(APP, brief.id, RISK))?.severity, { timeout: 20_000 })
      .toBe('medium');
    const risk = await findSolutionRisk(APP, brief.id, RISK);
    expect(risk.workspace_id).toBe(APP.workspaceId);
    expect(risk.brief_id).toBe(brief.id);

    // 11. And a reload shows what the rows say, so the screen reads the database rather than a
    //     client-side copy of what it just wrote.
    await settle(page);
    await page.reload();
    await expect(page.getByText(REQUIREMENT)).toBeVisible();
    await expect(page.getByText(RISK)).toBeVisible();
  });
});
