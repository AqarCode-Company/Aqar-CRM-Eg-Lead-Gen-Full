/**
 * Assistant: ask -> the answer proposes a change to a company -> nothing is written until the owner
 * approves -> approving writes it. A second proposal is rejected and writes nothing.
 *
 * The provider is a small server in this file. The API is given its address through the product's own
 * provider form, so the whole path runs and no real model is ever called.
 */
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { SEEDED_COMPANY } from '../lib/config.mjs';
import { APP, WORKSPACE, openScreen, resetWorkspace, sql } from '../lib/growth.mjs';

const MODEL = 'journey-model';
const ANSWER = 'لقيت رقم أحدث للفندق، واقترحت تحديثه.';

test.use({ baseURL: APP.origin });

test.describe('growth-operations assistant journey', () => {
  let provider;
  let company;
  let proposedPhone = '';

  test.beforeAll(async () => {
    await resetWorkspace('assistant_proposals', 'assistant_settings', 'assistant_providers');
    [company] = await sql('select id, phone from crm.companies where workspace_id = $1 and name_ar = $2', [WORKSPACE, SEEDED_COMPANY.nameAr]);

    provider = createServer((request, response) => {
      const chunks = [];
      request.on('data', (chunk) => chunks.push(chunk));
      request.on('end', () => {
        response.setHeader('Content-Type', 'application/json');
        if (request.url.endsWith('/models')) {
          response.end(JSON.stringify({ data: [{ id: MODEL, name: 'Journey model', context_length: 8000 }] }));
          return;
        }
        const body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
        const asked = body.messages?.some((message) => message.role === 'user' && message.content.includes('حدّث رقم'));
        const message = asked
          ? {
              role: 'assistant',
              content: ANSWER,
              tool_calls: [
                {
                  id: 'call-1',
                  type: 'function',
                  function: { name: 'update_company', arguments: JSON.stringify({ companyId: company.id, phone: proposedPhone }) },
                },
              ],
            }
          : { role: 'assistant', content: 'تمام' };
        response.end(JSON.stringify({ choices: [{ message, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
      });
    });
    await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  });

  test.afterAll(async () => {
    if (provider) await new Promise((resolve) => provider.close(resolve));
  });

  test('writes a proposed change only after it is approved', async ({ page }) => {
    const phone = async () => (await sql('select phone from crm.companies where id = $1', [company.id]))[0].phone;
    const statuses = async () =>
      (await sql('select status from crm.assistant_proposals where workspace_id = $1 order by created_at', [WORKSPACE])).map((row) => row.status);

    await openScreen(page, '/assistant');
    await page.getByLabel('اسم المزوّد').fill('مزوّد اختبار الرحلة');
    await page.getByLabel('عنوان الـ API').fill(`http://127.0.0.1:${provider.address().port}/v1`);
    await page.getByLabel('المفتاح', { exact: true }).fill('journey-key-not-real');
    await page.getByRole('button', { name: 'اختبار وحفظ' }).click();
    const question = page.getByLabel('اكتب رسالتك…');
    await expect(question).toBeEnabled();

    proposedPhone = '01062449411';
    await question.fill('حدّث رقم فندق كليوباترا');
    await question.press('Enter');
    const chat = page.getByRole('log', { name: 'المحادثة' });
    await expect(chat).toContainText(ANSWER);
    await expect(chat.getByRole('link', { name: SEEDED_COMPANY.nameAr })).toBeVisible();
    await expect(chat).toContainText(proposedPhone);
    expect(await phone()).toBe(company.phone);
    expect(await statuses()).toEqual(['proposed']);

    // After a reload the conversation is gone and the proposal is not.
    await page.reload();
    const waiting = page.getByRole('list', { name: 'اقتراحات مستنية قرارك' });
    await waiting.getByRole('button', { name: /^اعتماد/ }).click();
    await expect(waiting).toContainText('منفّذ');
    expect(await phone()).toBe(proposedPhone);
    expect(await statuses()).toEqual(['applied']);

    proposedPhone = '01062449422';
    await question.fill('حدّث رقم الفندق تاني');
    await page.getByRole('button', { name: 'إرسال', exact: true }).click();
    await chat.getByRole('button', { name: /^رفض/ }).click();
    await expect(chat).toContainText('مرفوض');
    expect(await phone()).toBe('01062449411');
    expect(await statuses()).toEqual(['applied', 'rejected']);
  });
});
