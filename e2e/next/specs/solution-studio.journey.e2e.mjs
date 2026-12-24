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

    // 11. Editing a requirement in place. The row is found by the text it holds to open the form,
    //     and by the field it then contains while it is open: in edit mode the statement lives in an
    //     input's value, which a text filter cannot see.
    await page
      .getByRole('listitem')
      .filter({ hasText: REQUIREMENT })
      .getByRole('button', { name: 'عدّل' })
      .click();
    const editingRequirement = page.getByRole('listitem').filter({ has: page.getByLabel('المتطلب', { exact: true }) });
    // The statement field, named by its visible label. It is not a required field, so getByLabel
    // with exact is safe here; the trap the create form hit is the asterisk inside a required
    // field's label.
    await editingRequirement.getByLabel('المتطلب', { exact: true }).fill(EDITED_REQUIREMENT);
    await editingRequirement.getByRole('button', { name: 'احفظ المتطلب' }).click();
    await expect
      .poll(async () => (await findSolutionRequirement(APP, brief.id, EDITED_REQUIREMENT))?.statement, { timeout: 20_000 })
      .toBe(EDITED_REQUIREMENT);
    // The update rewrote the row rather than inserting a second one beside it.
    expect(await findSolutionRequirement(APP, brief.id, REQUIREMENT)).toBeNull();

    // 12. Removing it takes one confirmation, and the row is gone from the database rather than
    //     hidden on screen.
    const editedRequirementRow = page.getByRole('listitem').filter({ hasText: EDITED_REQUIREMENT });
    await editedRequirementRow.getByRole('button', { name: 'احذف' }).click();
    await expect(editedRequirementRow.getByText('تحذف المتطلب ده؟')).toBeVisible();
    // Two Remove buttons are in the row once the confirmation is open: the one that opened it and
    // the one that carries it out, which is the last.
    await editedRequirementRow.getByRole('button', { name: 'احذف' }).last().click();
    await expect
      .poll(async () => (await findSolutionRequirement(APP, brief.id, EDITED_REQUIREMENT)) === null, { timeout: 20_000 })
      .toBe(true);

    // 13. The same two actions on the risk.
    await page
      .getByRole('listitem')
      .filter({ hasText: RISK })
      .getByRole('button', { name: 'عدّل' })
      .click();
    const editingRisk = page.getByRole('listitem').filter({ has: page.getByLabel('الخطر', { exact: true }) });
    await editingRisk.getByLabel('الخطر', { exact: true }).fill(EDITED_RISK);
    await editingRisk.getByRole('button', { name: 'احفظ الخطر' }).click();
    await expect
      .poll(async () => (await findSolutionRisk(APP, brief.id, EDITED_RISK))?.description, { timeout: 20_000 })
      .toBe(EDITED_RISK);
    expect(await findSolutionRisk(APP, brief.id, RISK)).toBeNull();

    const editedRiskRow = page.getByRole('listitem').filter({ hasText: EDITED_RISK });
    await editedRiskRow.getByRole('button', { name: 'احذف' }).click();
    await expect(editedRiskRow.getByText('تحذف الخطر ده؟')).toBeVisible();
    await editedRiskRow.getByRole('button', { name: 'احذف' }).last().click();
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
});
