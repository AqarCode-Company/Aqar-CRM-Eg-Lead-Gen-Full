// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { I18nProvider } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';

const parsePastedTableText = vi.fn();
const commitCompetitorImport = vi.fn();
const switchWorkbookSheet = vi.fn();
const findCompetitorMappingTemplate = vi.fn();
const saveCompetitorMappingTemplate = vi.fn();
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.com', getIdToken: async () => 't' } }),
}));
vi.mock('./spreadsheetReader', () => ({
  parsePastedTableText: (...args: unknown[]) => parsePastedTableText(...args),
  fetchPublicGoogleSheet: vi.fn(),
  parseSpreadsheetFile: vi.fn(),
  switchWorkbookSheet: (...args: unknown[]) => switchWorkbookSheet(...args),
}));
vi.mock('./competitorImportService', () => ({
  commitCompetitorImport: (...args: unknown[]) => commitCompetitorImport(...args),
  findCompetitorMappingTemplate: (...args: unknown[]) => findCompetitorMappingTemplate(...args),
  saveCompetitorMappingTemplate: (...args: unknown[]) => saveCompetitorMappingTemplate(...args),
}));

import { CompetitorImportView } from './CompetitorImportView';

afterEach(() => {
  cleanup();
  parsePastedTableText.mockReset();
  commitCompetitorImport.mockReset();
  switchWorkbookSheet.mockReset();
  findCompetitorMappingTemplate.mockReset();
  saveCompetitorMappingTemplate.mockReset();
});

describe('competitor import centre', () => {
  it('previews what it will create, what it will reject and what it skips', async () => {
    findCompetitorMappingTemplate.mockResolvedValue(null);
    saveCompetitorMappingTemplate.mockResolvedValue(undefined);
    const parsed = {
      sourceType: 'csv',
      fileName: 'المنافسون',
      fileHash: 'abc',
      sheetNames: ['المنافسون'],
      activeSheet: 'المنافسون',
      headers: ['المنافس', 'النوع', 'المدينة', 'السعر'],
      rows: [
        { المنافس: 'وكالة جديدة', النوع: 'وكالة', المدينة: 'القاهرة', السعر: '1000' },
        { المنافس: 'هوتيلوجيكس', النوع: 'أجنبي', المدينة: 'مصر', السعر: 'غير معلن' },
        { المنافس: '', النوع: 'وكالة', المدينة: 'مصر', السعر: '0' },
      ],
    };
    switchWorkbookSheet.mockResolvedValue(parsed);
    parsePastedTableText.mockResolvedValue({
      sourceType: 'csv',
      fileName: 'المنافسون',
      fileHash: 'abc',
      sheetNames: ['المنافسون'],
      activeSheet: 'المنافسون',
      headers: ['المنافس', 'النوع', 'المدينة', 'السعر'],
      rows: [
        { المنافس: 'وكالة جديدة', النوع: 'وكالة', المدينة: 'القاهرة', السعر: '1000' },
        { المنافس: 'هوتيلوجيكس', النوع: 'أجنبي', المدينة: 'مصر', السعر: 'غير معلن' },
        { المنافس: '', النوع: 'وكالة', المدينة: 'مصر', السعر: '0' },
      ],
    });
    commitCompetitorImport.mockResolvedValue({
      created: 2,
      skipped: 0,
      services: 2,
      prices: 2,
      evidence: 1,
      errors: [],
    });

    render(
      <I18nProvider>
        <ToastProvider>
          <CompetitorImportView onImported={() => {}} />
        </ToastProvider>
      </I18nProvider>,
    );

    const paste = screen.getByPlaceholderText('انسخ الصفوف من الجدول والصقها هنا');
    fireEvent.change(paste, { target: { value: 'المنافس,النوع\nوكالة جديدة,وكالة' } });
    fireEvent.click(screen.getByText('استخدام الجدول الملصوق'));
    await waitFor(() => expect(screen.getByText('ربط الأعمدة')).toBeTruthy());

    fireEvent.click(screen.getByText('تحليل الصفوف'));
    await waitFor(() => expect(screen.getByText('معاينة قبل الاستيراد')).toBeTruthy());
    expect(screen.getAllByText(/جاهز للاستيراد/).length).toBeGreaterThan(0);
    expect(screen.getByText('وكالة جديدة')).toBeTruthy();

    fireEvent.click(screen.getByText('اعتماد الاستيراد'));
    await waitFor(() => expect(commitCompetitorImport).toHaveBeenCalled());
    await waitFor(() => expect(commitCompetitorImport).toHaveBeenCalledTimes(1));
  });

  it('names the rows that were not saved instead of announcing a finished import', async () => {
    findCompetitorMappingTemplate.mockResolvedValue(null);
    saveCompetitorMappingTemplate.mockResolvedValue(undefined);
    const parsed = {
      sourceType: 'csv',
      fileName: 'competitors',
      fileHash: 'abc',
      sheetNames: ['competitors'],
      activeSheet: 'competitors',
      headers: ['المنافس'],
      rows: [{ المنافس: 'وكالة جديدة' }],
    };
    switchWorkbookSheet.mockResolvedValue(parsed);
    parsePastedTableText.mockResolvedValue(parsed);
    commitCompetitorImport.mockResolvedValue({
      created: 0, skipped: 0, services: 0, prices: 0, evidence: 0,
      errors: [{ name: 'وكالة لم تُحفظ', message: 'write failed' }],
    });
    const onImported = vi.fn();
    render(
      <I18nProvider>
        <ToastProvider>
          <CompetitorImportView onImported={onImported} />
        </ToastProvider>
      </I18nProvider>,
    );
    fireEvent.change(screen.getByPlaceholderText('انسخ الصفوف من الجدول والصقها هنا'), { target: { value: 'المنافس\nوكالة جديدة' } });
    fireEvent.click(screen.getByText('استخدام الجدول الملصوق'));
    fireEvent.click(await screen.findByText('تحليل الصفوف'));
    fireEvent.click(await screen.findByText('اعتماد الاستيراد'));

    expect(await screen.findByText('وكالة لم تُحفظ')).toBeTruthy();
    expect(screen.getByText('الاستيراد خلص، وفيه صفوف ماتحفظتش')).toBeTruthy();
    expect(screen.queryByText('تم الاستيراد')).toBeNull();
    expect(onImported).not.toHaveBeenCalled();
  });
});
