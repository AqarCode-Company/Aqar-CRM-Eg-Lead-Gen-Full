/**
 * One research project from its first question to its printed report, on the Next.js runtime.
 *
 *   create the project -> a move the server refuses until there is a question -> a source, a verified
 *   finding that cites it, a hypothesis and its test -> conclude -> the record is read-only -> report.
 *
 * What matters is what the server enforces: a project does not start without a question or conclude
 * without a conclusion, and the report shows the certainty and the source each finding was saved with.
 */
import { expect, test } from '@playwright/test';
import { appFor } from '../lib/config.mjs';
import { signIn } from '../lib/session.mjs';
import { seedEvidenceSource, seedWorkspace } from '../lib/workspace.mjs';

const APP = appFor('market-research');
test.use({ baseURL: APP.origin });

const run = Date.now();
const TITLE = `سوق العيادات ${run}`;
const SOURCE = `تقرير الوزارة ${run}`;

test('takes a research project from a question to a report', async ({ page }) => {
  await seedWorkspace(APP);
  await seedEvidenceSource(APP, { id: `research-journey-${run}`, title: SOURCE, url: `https://example.com/report-${run}` });

  await page.goto('/research');
  await signIn(page, APP);
  const dialog = page.getByRole('dialog');
  const field = (label) => dialog.locator(`[data-field-label="${label}"]`);
  const save = async () => {
    await dialog.getByRole('button', { name: 'حفظ' }).click();
    await expect(dialog).toBeHidden();
  };
  const pick = async (label, option) => {
    await field(label).getByRole('combobox').click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  const add = async (kind, body) => {
    await page.getByRole('button', { name: `إضافة: ${kind}`, exact: true }).click();
    await field('النص').getByRole('textbox').fill(body);
    await save();
    await expect(page.getByText(body)).toBeVisible();
  };

  await page.getByRole('button', { name: 'مشروع جديد' }).click();
  await field('العنوان').getByRole('textbox').fill(TITLE);
  await pick('السوق', 'الفنادق والضيافة');
  await pick('الدولة', 'مصر');
  await pick('الاتجاه', 'الشمال');
  // On by default; off here, so the refusal below has a project without a question to refuse.
  await dialog.getByRole('checkbox', { name: 'ابدأ بالأسئلة الأساسية' }).click();
  await dialog.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
  // The market and place are read back from the server, not kept by the form.
  await expect(page.getByRole('definition').filter({ hasText: 'الفنادق والضيافة' })).toBeVisible();
  await expect(page.getByRole('definition').filter({ hasText: 'الشمال · مصر' })).toBeVisible();

  // What the workspace holds on that choice is counted when the page opens.
  await expect(page.getByRole('region', { name: 'اللي عندك عن السوق ده النهارده' })).toBeVisible();

  // The server, not the screen, refuses to start a project that asks nothing.
  await page.getByRole('button', { name: 'ابدأ البحث' }).click();
  await expect(page.getByText('ضيف سؤال قبل ما تبدأ البحث.')).toBeVisible();
  await add('سؤال', 'مين بيقرر الشراء؟');
  await page.getByRole('button', { name: 'ابدأ البحث' }).click();
  await expect(page.getByText('شغال', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'إضافة: نتيجة' }).click();
  await field('نتيجة').getByRole('textbox').fill('مدير العيادة هو اللي بيمضي');
  await pick('درجة التأكد', 'مؤكدة');
  await expect(dialog.getByRole('button', { name: 'حفظ' })).toBeDisabled();
  await dialog.getByPlaceholder('ابحث في مكتبة الأدلة').fill(SOURCE);
  await dialog.getByRole('checkbox', { name: SOURCE }).click();
  await save();

  await add('فرضية', 'الدكتور هو اللي بيقرر');
  await page.getByRole('button', { name: /^سجّل اختبار/ }).click();
  await pick('النتيجة طلعت', 'اتنفت');
  await pick('بناءً على النتيجة', 'مدير العيادة هو اللي بيمضي');
  await field('اختبرت إيه، وإزاي').getByRole('textbox').fill('عشر مكالمات');
  await save();
  await expect(page.getByText('اتنفت: عشر مكالمات')).toBeVisible();

  await add('خلاصة', 'نكلّم المدير الأول');
  await page.getByRole('button', { name: 'اقفل المشروع' }).click();
  await expect(page.getByRole('button', { name: 'إعادة فتح' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^إضافة: / })).toHaveCount(0);

  await page.getByRole('button', { name: 'التقرير' }).click();
  const report = page.getByRole('article', { name: TITLE });
  await expect(report.getByText('مدير العيادة هو اللي بيمضي (مؤكدة)')).toBeVisible();
  await expect(report.getByRole('link', { name: SOURCE })).toBeVisible();
  await expect(report.getByText('الدكتور هو اللي بيقرر (اتنفت)')).toBeVisible();

  // Printed, the sheet stays and the shell goes.
  await page.emulateMedia({ media: 'print' });
  await expect(report).toBeVisible();
  await expect(page.getByRole('button', { name: 'طباعة' })).toBeHidden();
});
