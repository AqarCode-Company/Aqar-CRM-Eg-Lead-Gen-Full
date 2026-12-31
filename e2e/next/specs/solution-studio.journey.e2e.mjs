/**
 * One real journey through Solution Studio, on the Next.js runtime.
 *
 *   sign in -> create a solution through the screen -> edit its brief -> move its status ->
 *   add a requirement and a risk against it -> edit and remove both -> read every row out of
 *   PostgreSQL.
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
  findSolutionHandoff,
  findSolutionRequirement,
  findSolutionRisk,
  seedHandoffProjects,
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
const EDITED_REQUIREMENT = 'قائمة تحقق لكل مرحلة تسليم، موقعة من المالك.';
const RISK = 'مالك الفندق مش متاح في أسبوع الإطلاق.';
const EDITED_RISK = 'مالك الفندق مش متاح في أسبوع الإطلاق، والقرار بيتأخر لحد ما يرجع.';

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

    // 4. Create a solution in the dialog the page header opens.
    await page.getByRole('button', { name: 'حل جديد' }).first().click();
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
    await page.getByRole('button', { name: 'أضف متطلب' }).click();
    await page.getByRole('dialog').getByRole('textbox', { name: 'المتطلب', exact: true }).fill(REQUIREMENT);
    await page.getByRole('button', { name: 'احفظ المتطلب' }).click();
    await expect
      .poll(async () => (await findSolutionRequirement(APP, brief.id, REQUIREMENT))?.priority, { timeout: 20_000 })
      .toBe('should');
    const requirement = await findSolutionRequirement(APP, brief.id, REQUIREMENT);
    expect(requirement.workspace_id).toBe(APP.workspaceId);
    expect(requirement.kind).toBe('functional');

    // 10. A risk against the same solution.
    await page.getByRole('button', { name: 'أضف خطر' }).click();
    await page.getByRole('dialog').getByRole('textbox', { name: 'الخطر', exact: true }).fill(RISK);
    await page.getByRole('button', { name: 'احفظ الخطر' }).click();
    await expect
      .poll(async () => (await findSolutionRisk(APP, brief.id, RISK))?.severity, { timeout: 20_000 })
      .toBe('medium');
    const risk = await findSolutionRisk(APP, brief.id, RISK);
    expect(risk.workspace_id).toBe(APP.workspaceId);
    expect(risk.brief_id).toBe(brief.id);

    // 11. Editing a requirement, in the dialog its row opens.
    await page.getByRole('button', { name: `عدّل: ${REQUIREMENT}`, exact: true }).click();
    await page.getByRole('dialog').getByRole('textbox', { name: 'المتطلب', exact: true }).fill(EDITED_REQUIREMENT);
    await page.getByRole('button', { name: 'احفظ المتطلب' }).click();
    await expect
      .poll(async () => (await findSolutionRequirement(APP, brief.id, EDITED_REQUIREMENT))?.statement, { timeout: 20_000 })
      .toBe(EDITED_REQUIREMENT);
    // The update rewrote the row rather than inserting a second one beside it.
    expect(await findSolutionRequirement(APP, brief.id, REQUIREMENT)).toBeNull();

    // 12. Removing it takes one confirmation, and the row is gone from the database rather than
    //     hidden on screen.
    await page.getByRole('button', { name: `احذف: ${EDITED_REQUIREMENT}`, exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'تحذف المتطلب ده؟' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'احذف', exact: true }).click();
    await expect
      .poll(async () => (await findSolutionRequirement(APP, brief.id, EDITED_REQUIREMENT)) === null, { timeout: 20_000 })
      .toBe(true);

    // 13. The same two actions on the risk.
    await page.getByRole('button', { name: `عدّل: ${RISK}`, exact: true }).click();
    await page.getByRole('dialog').getByRole('textbox', { name: 'الخطر', exact: true }).fill(EDITED_RISK);
    await page.getByRole('button', { name: 'احفظ الخطر' }).click();
    await expect
      .poll(async () => (await findSolutionRisk(APP, brief.id, EDITED_RISK))?.description, { timeout: 20_000 })
      .toBe(EDITED_RISK);
    expect(await findSolutionRisk(APP, brief.id, RISK)).toBeNull();

    await page.getByRole('button', { name: `احذف: ${EDITED_RISK}`, exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'تحذف الخطر ده؟' })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'احذف', exact: true }).click();
    await expect
      .poll(async () => (await findSolutionRisk(APP, brief.id, EDITED_RISK)) === null, { timeout: 20_000 })
      .toBe(true);

    // 14. And a reload shows what the rows say, so the screen reads the database rather than a
    //     client-side copy of what it just wrote. Both rows are gone, so the empty states are what
    //     a reload has to show.
    await settle(page);
    await page.reload();
    await expect(page.getByText(EDITED_REQUIREMENT)).toHaveCount(0);
    await expect(page.getByText(EDITED_RISK)).toHaveCount(0);
    await expect(page.getByText('مفيش متطلب مسجّل لسه.')).toBeVisible();
    await expect(page.getByText('مفيش خطر مسجّل لسه.')).toBeVisible();
  });

  test('finds and hands off to a delivery project beyond the first page', async ({ page }) => {
    const targetId = await seedHandoffProjects(APP);
    const title = 'حل اختبار تسليم المشروع القديم';
    await page.goto('/solutions');
    await signIn(page, APP);
    await page.goto('/solutions');
    await page.getByRole('button', { name: 'حل جديد' }).first().click();
    await page.getByRole('textbox', { name: 'عنوان الحل', exact: true }).fill(title);
    await page.getByLabel('المشكلة اللي بيحلها', { exact: true }).fill('اختبار ربط مشروع التسليم');
    await page.getByRole('button', { name: 'أنشئ الحل' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await page.getByRole('button', { name: 'إنشاء مخطط' }).click();
    await expect(page.getByRole('button', { name: 'إضافة خطوة' })).toBeVisible();
    await page.reload();
    await page.getByRole('searchbox', { name: 'ابحث عن مشروع أو شركة' }).fill('Handoff older target');
    await page.getByRole('combobox', { name: 'مشروع التسليم' }).click();
    await page.getByRole('option', { name: 'Handoff older target' }).click();
    await page.getByRole('button', { name: 'تسليم للمشروع' }).click();
    await expect.poll(async () => {
      const brief = await findSolutionBriefByTitle(APP, title);
      return brief ? findSolutionHandoff(APP, brief.id) : null;
    }).toBe(targetId);
  });
});
