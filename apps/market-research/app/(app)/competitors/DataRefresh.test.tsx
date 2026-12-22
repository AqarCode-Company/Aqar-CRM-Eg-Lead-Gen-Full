// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { I18nProvider } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';
import type { Competitor } from '../../../features/competitors/types';

const listCompetitorsPage = vi.hoisted(() => vi.fn());
const commitCompetitorImport = vi.hoisted(() => vi.fn());
const parsePastedTableText = vi.hoisted(() => vi.fn());
const switchWorkbookSheet = vi.hoisted(() => vi.fn());
const findCompetitorMappingTemplate = vi.hoisted(() => vi.fn());
const saveCompetitorMappingTemplate = vi.hoisted(() => vi.fn());
const routerPush = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush }),
  usePathname: () => '/competitors',
}));
// The sign-in screen is only rendered when signed out, but importing it loads the Firebase session,
// which this route test has no use for.
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => null }));
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({
    authReady: true,
    user: { uid: 'ws-1', email: 'owner@example.com', getIdToken: async () => 't' },
  }),
}));
vi.mock('../../../features/competitors/competitorService', () => ({
  listCompetitorsPage: (...args: unknown[]) => listCompetitorsPage(...args),
  createCompetitor: vi.fn(),
  archiveCompetitor: vi.fn(),
}));
vi.mock('../../../features/competitors/competitorImportService', () => ({
  commitCompetitorImport: (...args: unknown[]) => commitCompetitorImport(...args),
  findCompetitorMappingTemplate: (...args: unknown[]) => findCompetitorMappingTemplate(...args),
  saveCompetitorMappingTemplate: (...args: unknown[]) => saveCompetitorMappingTemplate(...args),
}));
vi.mock('../../../features/competitors/spreadsheetReader', () => ({
  parsePastedTableText: (...args: unknown[]) => parsePastedTableText(...args),
  fetchPublicGoogleSheet: vi.fn(),
  parseSpreadsheetFile: vi.fn(),
  switchWorkbookSheet: (...args: unknown[]) => switchWorkbookSheet(...args),
}));

const { DataRefreshProvider } = await import('./DataRefresh');
const { CompetitorsGate } = await import('./CompetitorsGate');
const { CompetitorImportGate } = await import('./import/CompetitorImportGate');

const row = (id: string, name: string): Competitor => ({
  id,
  ownerId: 'ws-1',
  nameAr: name,
  nameEn: null,
  displayName: name,
  normalizedName: name,
  competitorType: 'agency',
  classification: 'direct',
  positioning: null,
  status: 'active',
  city: 'القاهرة',
  countryCode: 'EG',
  website: null,
  notes: null,
  lastVerifiedAt: null,
  importBatchId: null,
  isDeleted: false,
  createdAt: null,
  updatedAt: null,
});

const sheet = {
  sourceType: 'csv',
  fileName: 'المنافسون',
  fileHash: 'abc',
  sheetNames: ['المنافسون'],
  activeSheet: 'المنافسون',
  headers: ['المنافس', 'النوع', 'المدينة', 'السعر'],
  rows: [{ المنافس: 'منافس مستورد', النوع: 'وكالة', المدينة: 'القاهرة', السعر: '1000' }],
};

/**
 * The directory and the import centre rendered under the one host the `/competitors` layout
 * provides, which is how a write on one route reaches a view on another.
 */
function renderModule() {
  return render(
    <I18nProvider>
      <ToastProvider>
        <DataRefreshProvider>
          <CompetitorsGate />
          <CompetitorImportGate />
        </DataRefreshProvider>
      </ToastProvider>
    </I18nProvider>,
  );
}

async function runImport() {
  fireEvent.change(screen.getByPlaceholderText('انسخ الصفوف من الجدول والصقها هنا'), {
    target: { value: 'المنافس,النوع\nمنافس مستورد,وكالة' },
  });
  fireEvent.click(screen.getByText('استخدام الجدول الملصوق'));
  await waitFor(() => expect(screen.getByText('ربط الأعمدة')).toBeTruthy());
  fireEvent.click(screen.getByText('تحليل الصفوف'));
  await waitFor(() => expect(screen.getByText('معاينة قبل الاستيراد')).toBeTruthy());
  fireEvent.click(screen.getByText('اعتماد الاستيراد'));
  await waitFor(() => expect(commitCompetitorImport).toHaveBeenCalledTimes(1));
}

beforeEach(() => {
  listCompetitorsPage.mockReset();
  commitCompetitorImport.mockReset();
  parsePastedTableText.mockReset();
  switchWorkbookSheet.mockReset();
  findCompetitorMappingTemplate.mockReset();
  saveCompetitorMappingTemplate.mockReset();

  parsePastedTableText.mockResolvedValue(sheet);
  switchWorkbookSheet.mockResolvedValue(sheet);
  findCompetitorMappingTemplate.mockResolvedValue(null);
  saveCompetitorMappingTemplate.mockResolvedValue(undefined);
  commitCompetitorImport.mockResolvedValue({
    created: 1,
    skipped: 0,
    services: 1,
    prices: 1,
    evidence: 0,
    errors: [],
  });

  // The directory reads once before the import and once after it, so the second response carries a
  // row the first one did not: seeing it proves the route re-read rather than reused its old rows.
  let reads = 0;
  listCompetitorsPage.mockImplementation(async () => {
    reads += 1;
    const items = reads <= 2
      ? [row('cmp-1', 'وكالة النيل')]
      : [row('cmp-1', 'وكالة النيل'), row('cmp-2', 'منافس وصل بعد الاستيراد')];
    return { items, totalCount: items.length, page: 1, pageSize: 25, hasMore: false };
  });
});

afterEach(cleanup);

describe('competitor module refresh', () => {
  it('re-reads the directory when an import on another route completes', async () => {
    renderModule();

    expect(await screen.findByText('وكالة النيل')).toBeTruthy();
    expect(screen.queryByText('منافس وصل بعد الاستيراد')).toBeNull();
    const readsBeforeImport = listCompetitorsPage.mock.calls.length;

    await runImport();

    // The import told the route host, so the mounted directory read again with no reload.
    await waitFor(() =>
      expect(listCompetitorsPage.mock.calls.length).toBeGreaterThan(readsBeforeImport),
    );
    expect(await screen.findByText('منافس وصل بعد الاستيراد')).toBeTruthy();
  });

  it('leaves a view outside the host on a fixed tick instead of failing to render', async () => {
    // No DataRefreshProvider: the import centre still completes, with nothing to notify.
    render(
      <I18nProvider>
        <ToastProvider>
          <CompetitorImportGate />
        </ToastProvider>
      </I18nProvider>,
    );

    await runImport();

    expect(listCompetitorsPage).not.toHaveBeenCalled();
  });
});
