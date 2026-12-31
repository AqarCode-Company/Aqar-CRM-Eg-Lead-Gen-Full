// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Switching lead presets has to re-decide the sector.
 *
 * Every shipped batch goes through one loader, and that loader used to set the hotels sector only
 * for the hospitality batches. So after the hospitality preset, loading the travel batch left
 * hotels selected and the travel companies were imported under the accommodation sector. Each
 * switch now applies the batch's own sector, and a batch with no sector of its own clears the
 * selection instead of inheriting the previous one.
 */
const { parsePastedTableText, suggestColumnMapping, analyzeImportRows, showToast } = vi.hoisted(() => ({
  parsePastedTableText: vi.fn(),
  suggestColumnMapping: vi.fn(() => ({})),
  analyzeImportRows: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ user: { uid: 'u1', getIdToken: async () => 'id-token' } }),
}));
vi.mock('@aqar/i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: 'en' }) }));
vi.mock('@aqar/ui/toast', () => ({ useToast: () => ({ showToast }) }));
vi.mock('./importService', () => ({
  parsePastedTableText: (...args: unknown[]) => (parsePastedTableText as (...inner: unknown[]) => unknown)(...args),
  suggestColumnMapping: (...args: unknown[]) => (suggestColumnMapping as (...inner: unknown[]) => unknown)(...args),
  listImportBatches: async () => [],
  listMappingTemplates: async () => [],
  analyzeImportRows: (...args: unknown[]) => (analyzeImportRows as (...inner: unknown[]) => unknown)(...args),
  executeImportBatch: vi.fn(),
  fetchPublicGoogleSheet: vi.fn(),
  switchWorkbookSheet: vi.fn(),
  undoImportBatch: vi.fn(),
  parseSpreadsheetFile: vi.fn(),
  saveMappingTemplate: vi.fn(),
}));

const { ImportsView } = await import('./ImportsView');
type ReferenceDataBundle = import('../crm/types').ReferenceDataBundle;

const sector = (id: string, code: string, nameEn: string, sortOrder: number) => ({
  id,
  ownerId: 'u1',
  code,
  nameAr: nameEn,
  nameEn,
  sortOrder,
  isActive: true,
  createdAt: null,
  updatedAt: null,
});

const refs = {
  sectors: [sector('sec_hotels', 'hotels', 'Hotels & Hospitality', 1), sector('sec_travel', 'travel', 'Travel & Tourism', 3)],
  markets: [],
  countries: [
    { id: 'ctr_eg', ownerId: 'u1', code: 'EG', nameAr: 'مصر', nameEn: 'Egypt', callingCode: '+20', isActive: true, createdAt: null, updatedAt: null },
  ],
  regions: [],
  pipelineStages: [],
  sources: [],
  tags: [],
} as unknown as ReferenceDataBundle;

const parsedBatch = {
  sourceType: 'paste' as const,
  fileName: 'batch',
  fileHash: 'hash',
  sheetNames: ['Sheet1'],
  activeSheet: 'Sheet1',
  headers: ['الاسم'],
  rows: [{ 'الاسم': 'شركة' }],
};

/** The sector control, named by its own field label rather than by position on the page. */
const sectorValue = () => screen.getByRole('combobox', { name: 'companies.sector' }).textContent ?? '';

/** Step 1 -> 2 -> 3 for the batch a preset loads, leaving the defaults card on screen. */
const loadPreset = async (presetLabel: string) => {
  fireEvent.click(screen.getByText(presetLabel));
  await screen.findByText('common.next');
  fireEvent.click(screen.getByText('common.next'));
  await screen.findByText('imports.runDuplicateCheck');
};

const backToStepOne = async () => {
  fireEvent.click(screen.getByText('common.back'));
  await screen.findByText('common.next');
  fireEvent.click(screen.getByText('common.back'));
  await screen.findByText('imports.loadGharbiaHospitalityPreset');
};

afterEach(() => {
  cleanup();
  parsePastedTableText.mockReset();
  suggestColumnMapping.mockClear();
  analyzeImportRows.mockReset();
  showToast.mockReset();
});

describe('lead preset sector', () => {
  it('applies the travel sector when the travel preset replaces the hospitality preset', async () => {
    parsePastedTableText.mockResolvedValue(parsedBatch);
    analyzeImportRows.mockResolvedValue([]);

    render(<ImportsView refs={refs} timezone="Africa/Cairo" onDataChanged={() => {}} />);

    await loadPreset('imports.loadGharbiaHospitalityPreset');
    expect(sectorValue()).toBe('Hotels & Hospitality');

    await backToStepOne();
    await loadPreset('Load Gharbia travel agencies');
    expect(sectorValue()).toBe('Travel & Tourism');

    // The duplicate check is what every row of the batch is filed under, so this is the sector the
    // new companies get: travel, never the accommodation sector the previous preset left behind.
    fireEvent.click(screen.getByText('imports.runDuplicateCheck'));
    await waitFor(() => expect(analyzeImportRows).toHaveBeenCalled());
    expect(analyzeImportRows.mock.calls[0]?.[3]).toMatchObject({ sectorId: 'sec_travel' });
  });

  it('clears the sector for a preset that has none of its own', async () => {
    parsePastedTableText.mockResolvedValue(parsedBatch);

    render(<ImportsView refs={refs} timezone="Africa/Cairo" onDataChanged={() => {}} />);

    await loadPreset('imports.loadGharbiaHospitalityPreset');
    expect(sectorValue()).toBe('Hotels & Hospitality');

    await backToStepOne();
    await loadPreset('imports.loadGharbiaVenuesPreset');
    expect(sectorValue()).toBe('No sector');

    // An empty sector fails company validation, so the check stops and says why instead of
    // importing the batch under the sector the previous preset left behind.
    fireEvent.click(screen.getByText('imports.runDuplicateCheck'));
    await waitFor(() => expect(showToast).toHaveBeenCalled());
    expect(analyzeImportRows).not.toHaveBeenCalled();
  });
});
