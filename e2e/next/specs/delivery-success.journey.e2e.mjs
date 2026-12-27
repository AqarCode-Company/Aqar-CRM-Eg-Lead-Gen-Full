/**
 * One real journey through Delivery & Success, on the Next.js runtime.
 *
 *   sign in -> create a delivery project -> add its first milestone -> add a deliverable against
 *   that milestone -> read all three rows out of PostgreSQL.
 *
 * Delivery & Success has no legacy route, so there is nothing migrated to compare against. What
 * makes the app real is the chain: a project, a milestone under it, a deliverable under that
 * milestone. This asserts the chain reached the database, in this app's workspace, with the values
 * the form was given - not that the card redrew.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn, settle } from '../lib/session.mjs';
import {
  findChecklistItem,
  findDeliveryDeliverable,
  findDeliveryMilestone,
  findDeliveryProject,
  findProjectDocument,
  seedProjectDocument,
  seedWorkspace,
} from '../lib/workspace.mjs';

const APP = appFor('delivery-success');
test.use({ baseURL: APP.origin });

const PROJECT = { name: 'تشغيل فندق دهاب', client: 'فندق دهاب' };
const MILESTONE = 'التسليم الأول';
const DELIVERABLE = 'ملف الوصول للوحة التحكم';
const CRITERION = 'توقيع عقد التسليم';
const DOCUMENT = 'handover-signed.txt';
const DOCUMENT_BODY = 'signed handover, uploaded by the journey';

test.describe('delivery-success project journey', () => {
  test.beforeAll(async () => {
    await seedWorkspace(APP);
  });

  test('signs in, creates a project with a milestone and a deliverable, and all three rows are in PostgreSQL', async ({ page }) => {
    // 1. Signed out, the route shows the sign-in form.
    await page.goto('/projects');
    await expect(page.locator('input[type=email]')).toBeVisible();

    // 2. Sign in through the form the product shows.
    await signIn(page, APP);
    await page.goto('/projects');

    // 3. The screen is the delivery workspace.
    await expect(page.getByRole('heading', { name: 'مشاريع التسليم' })).toBeVisible();

    // 4. Create the project. The fields are found by role and accessible name rather than by label
    //    text: getByLabel matches the text inside the <label>, and a required field's label carries a
    //    visible asterisk that is hidden from assistive technology, so the label text and the name
    //    the control actually has are two different strings. getByRole reads the name. Do not
    //    "simplify" these back to getByLabel: they would match on the asterisk and stop meaning
    //    what they say.
    await page.getByRole('textbox', { name: 'اسم المشروع', exact: true }).fill(PROJECT.name);
    await page.getByRole('textbox', { name: 'العميل', exact: true }).fill(PROJECT.client);
    await page.getByRole('button', { name: 'أنشئ المشروع' }).click();

    // 5. The project row is in PostgreSQL, in this app's workspace.
    await expect
      .poll(async () => (await findDeliveryProject(APP, PROJECT.name))?.status, { timeout: 20_000 })
      .toBe('planned');
    const project = await findDeliveryProject(APP, PROJECT.name);
    expect(project.workspace_id).toBe(APP.workspaceId);
    expect(project.client_name).toBe(PROJECT.client);

    // 6. The create leaves the project open; if it is not, open it the way a reader would.
    const milestoneField = page.getByRole('textbox', { name: 'المرحلة', exact: true });
    if (!(await milestoneField.isVisible())) {
      await page.getByRole('button', { name: 'افتح' }).first().click();
    }

    // 7. The first milestone.
    await milestoneField.fill(MILESTONE);
    await page.getByRole('button', { name: 'أضف مرحلة' }).click();
    await expect
      .poll(async () => (await findDeliveryMilestone(APP, project.id, MILESTONE))?.status, { timeout: 20_000 })
      .toBe('pending');
    const milestone = await findDeliveryMilestone(APP, project.id, MILESTONE);
    expect(milestone.workspace_id).toBe(APP.workspaceId);
    expect(milestone.position).toBe(0);

    // 8. A deliverable against that milestone: open the picker the shared Select renders, then the
    //    option it offers, so the link is proven through the control a reader actually uses.
    await page.getByRole('textbox', { name: 'المخرج', exact: true }).fill(DELIVERABLE);
    // The milestone picker is a select trigger, so its role is combobox, not button: asking for a
    // button by that name waits for something the page never renders.
    await page.getByRole('combobox', { name: 'المرحلة اللي يتبعها' }).click();
    await page.getByRole('option', { name: MILESTONE }).click();
    await page.getByRole('button', { name: 'أضف مخرج' }).click();

    await expect
      .poll(async () => (await findDeliveryDeliverable(APP, project.id, DELIVERABLE))?.status, { timeout: 20_000 })
      .toBe('pending');
    const deliverable = await findDeliveryDeliverable(APP, project.id, DELIVERABLE);
    expect(deliverable.workspace_id).toBe(APP.workspaceId);
    expect(deliverable.kind).toBe('document');
    expect(deliverable.milestone_id).toBe(milestone.id);

    //    The chain moves: the project starts and the milestone is reached, through the screen.
    await page.getByRole('combobox', { name: 'الحالة', exact: true }).click();
    await page.getByRole('option', { name: 'جاري' }).click();
    await page.getByRole('button', { name: 'احفظ المشروع' }).click();
    await expect
      .poll(async () => (await findDeliveryProject(APP, PROJECT.name))?.status, { timeout: 20_000 })
      .toBe('in_progress');
    await page.getByRole('combobox', { name: `حالة المرحلة: ${MILESTONE}` }).click();
    await page.getByRole('option', { name: 'تم الوصول' }).click();
    await expect
      .poll(async () => (await findDeliveryMilestone(APP, project.id, MILESTONE))?.status, { timeout: 20_000 })
      .toBe('reached');

    // 9. The qualification checklist: a criterion added on the project's own screen is a row, and
    //    moving it to "met" changes that row rather than a client-side copy of it.
    await page.getByRole('textbox', { name: 'البند', exact: true }).fill(CRITERION);
    await page.getByRole('button', { name: 'إضافة بند' }).click();
    await expect
      .poll(async () => (await findChecklistItem(APP, project.id, CRITERION))?.state, { timeout: 20_000 })
      .toBe('pending');
    await page.getByRole('listitem').filter({ hasText: CRITERION }).getByRole('button', { name: 'متحقق' }).click();
    await expect
      .poll(async () => (await findChecklistItem(APP, project.id, CRITERION))?.state, { timeout: 20_000 })
      .toBe('met');
    const criterion = await findChecklistItem(APP, project.id, CRITERION);
    expect(criterion.workspace_id).toBe(APP.workspaceId);
    expect(criterion.project_id).toBe(project.id);

    // 10. A client document: an attachment row whose parent is this project - not a second store
    //     beside the CRM. The row is seeded rather than uploaded so that this step still proves the
    //     parent link and the list on a machine with no bucket; the upload itself is step 10b, and
    //     it is the step that needs the object store the job now runs.
    await seedProjectDocument(APP, project.id, DOCUMENT, 'text/plain', Buffer.byteLength(DOCUMENT_BODY, 'utf8'));
    const document = await findProjectDocument(APP, project.id, DOCUMENT);
    expect(document.workspace_id).toBe(APP.workspaceId);
    expect(document.delivery_project_id).toBe(project.id);
    expect(document.size_bytes).toBe(Buffer.byteLength(DOCUMENT_BODY, 'utf8'));

    // The picker is on the screen, so the reader has a way to add one.
    await expect(page.locator('input[type=file]')).toHaveCount(1);

    // 10b. A real upload, so the object store is exercised rather than merely started. The bytes go
    //      the way a person's do: the screen's own picker, then the app's own `attachment-upload`
    //      action, which posts the bytes and signs a PUT into the bucket from the API. Then they come
    //      back out through the presigned link the screen renders, which is the bucket answering for
    //      that key - not the row saying it did.
    //
    //      This is the first execution of that path anywhere. If it fails, the path is broken or the
    //      store is not reachable from the runner, and either answer is the point of the step.
    const UPLOADED = 'handover-uploaded.txt';
    const UPLOADED_BODY = 'handover signed in the browser, not seeded in the database';
    await page.locator('input[type=file]').setInputFiles({
      name: UPLOADED,
      mimeType: 'text/plain',
      buffer: Buffer.from(UPLOADED_BODY, 'utf8'),
    });

    // The row first, the link second, because the two failures mean different things and the order
    // is what tells them apart in one run. No row: the request never completed - the API refused it
    // (the client logs the action, the code and the message) or the PUT failed. A row but no link:
    // the upload worked and the screen rendered no downloadUrl, so the bytes are not reachable at the
    // key the row names. Asked the other way round, "the link never appeared" was true for both.
    let uploaded = null;
    await expect
      .poll(async () => {
        uploaded = await findProjectDocument(APP, project.id, UPLOADED);
        return uploaded !== null;
      }, {
        timeout: 30_000,
        message: `crm.attachments holds no row for "${UPLOADED}", so the upload request did not complete`,
      })
      .toBe(true);

    // The list reloads after a successful upload, so the link is in the document without a page
    // reload. Reaching this line means the row exists.
    const uploadedLink = page.getByRole('link', { name: UPLOADED });
    await expect(uploadedLink, `the row for "${UPLOADED}" exists but the screen rendered no link, so its downloadUrl is null`).toBeVisible({ timeout: 15_000 });
    expect(uploaded.workspace_id).toBe(APP.workspaceId);
    expect(uploaded.delivery_project_id).toBe(project.id);
    expect(uploaded.size_bytes).toBe(Buffer.byteLength(UPLOADED_BODY, 'utf8'));
    // The key is the API's own scheme (`attachmentKey`): workspace, entity, entity id, file name.
    expect(uploaded.storage_key).toBe(
      `attachments/${APP.workspaceId}/delivery_project/${project.id}/${UPLOADED}`,
    );

    // The bytes: a presigned GET on that key. Reading it back is the store answering, which is what
    // a row alone can never prove.
    const href = await uploadedLink.getAttribute('href');
    expect(href, 'the screen rendered no download link, so the bytes are not in the bucket').toBeTruthy();
    const downloaded = await page.request.get(href);
    expect(downloaded.ok(), `the bucket answered ${downloaded.status()} for ${href}`).toBe(true);
    expect(await downloaded.text()).toBe(UPLOADED_BODY);

    // 11. A reload shows what the rows say, so the screen reads the database rather than a
    //     client-side copy of what it just wrote.
    await settle(page);
    await page.reload();
    await expect(page.getByText(PROJECT.name)).toBeVisible();
    // A reload lands on the list, so the project is opened again before its record is read.
    await page.getByRole('button', { name: 'افتح' }).first().click();
    await expect(page.getByText(CRITERION)).toBeVisible();
  });
});
