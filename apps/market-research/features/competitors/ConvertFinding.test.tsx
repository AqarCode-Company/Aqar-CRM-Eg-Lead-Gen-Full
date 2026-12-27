// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';
import type { CompetitorFinding } from './types';

const createResearchOpportunity = vi.hoisted(() => vi.fn());
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.com' } }) }));
vi.mock('./researchCrm', async (original) => ({
  ...(await original<typeof import('./researchCrm')>()),
  createResearchOpportunity,
  getResearchReferences: async () => ({
    sectors: [{ id: 'sec-1', nameAr: 'ضيافة', nameEn: 'Hospitality' }],
    pipelineStages: [
      { id: 'stage-1', code: 'new_lead', nameAr: 'عميل جديد', nameEn: 'New lead', sectorId: 'sec-1', outcomeType: 'open', position: 1 },
    ],
  }),
  searchResearchCompanies: async () => [
    { id: 'co-1', nameAr: 'فندق النيل', nameEn: null, sectorId: 'sec-1', currentStageCode: 'new_lead' },
  ],
}));

import { ConvertFindingDialog } from './ConvertFindingDialog';

afterEach(() => {
  cleanup();
  createResearchOpportunity.mockReset();
});

const finding = { id: 'f-1', title: 'فجوة في الحجز', detail: null, status: 'approved' } as CompetitorFinding;

describe('converting a finding into an opportunity', () => {
  it('reads an amount typed in Arabic digits, refuses one that is not a number, and names the stage', async () => {
    createResearchOpportunity.mockResolvedValue('opp-1');
    render(
      <I18nProvider initialLocale="ar">
        <ToastProvider>
          <ConvertFindingDialog finding={finding} open onClose={() => {}} onConverted={() => {}} />
        </ToastProvider>
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'بحث' }));
    const company = await screen.findByRole('button', { name: /فندق النيل/ });
    await waitFor(() => expect(company.textContent).toContain('عميل جديد'));
    fireEvent.click(company);

    const amount = document.querySelector('input[inputmode="decimal"]') as HTMLInputElement;
    const convert = screen.getByRole('button', { name: 'إنشاء الفرصة' }) as HTMLButtonElement;
    fireEvent.change(amount, { target: { value: 'قريبًا' } });
    expect(convert.disabled).toBe(true);
    expect(screen.getByText('اكتب المبلغ أرقام بس')).toBeTruthy();

    fireEvent.change(amount, { target: { value: '٢٥٬٠٠٠' } });
    fireEvent.click(convert);
    await waitFor(() => expect(createResearchOpportunity).toHaveBeenCalledTimes(1));
    expect(createResearchOpportunity.mock.calls[0]?.[3]).toMatchObject({ estimatedValue: 25000, stageCode: 'new_lead' });
  });
});
