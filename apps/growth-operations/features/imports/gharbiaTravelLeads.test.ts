import { describe, expect, it } from 'vitest';
import { parsePastedTableText } from './importService';
import { GHARBIA_TRAVEL_LEADS_TSV } from './gharbiaTravelLeads';

/**
 * The Gharbia travel dataset keeps growing as cells are re-cut and units gain rows,
 * so nothing here counts columns or rows by hand. The test holds the shape together:
 * a header and rows that agree, plus the columns the import cannot work without.
 */
describe('the Gharbia travel dataset', () => {
  it('parses with a header and rows that agree on the column count, keeping the columns the import needs', async () => {
    const lines = GHARBIA_TRAVEL_LEADS_TSV.split('\n').filter((line) => line.trim().length > 0);
    const headerLine = lines[0] ?? '';
    const dataLines = lines.slice(1);
    const parsed = await parsePastedTableText(GHARBIA_TRAVEL_LEADS_TSV);

    const headerColumnCount = headerLine.split('\t').length;
    expect(headerColumnCount).toBe(15);
    const ragged = dataLines.filter((line) => line.split('\t').length !== headerColumnCount);
    expect(ragged).toEqual([]);
    expect(parsed.headers).toHaveLength(headerColumnCount);
    expect(parsed.rows).toHaveLength(dataLines.length);

    for (const column of ['الاسم', 'المنطقة', 'النوع', 'التليفون', 'المصدر', 'حالة التوثيق']) {
      expect(parsed.headers).toContain(column);
    }
  });
});


describe('the Gharbia hospitality verification contract', () => {
  it('does not mark a row verified without a published phone and source reference', async () => {
    const { GHARBIA_HOSPITALITY_LEADS_TSV } = await import('./gharbiaHospitalityLeads');
    const lines = GHARBIA_HOSPITALITY_LEADS_TSV.split('\\n').filter((line) => line.trim().length > 0);
    const headers = lines[0]?.split('\\t') ?? [];
    const phoneIndex = headers.indexOf('التليفون');
    const mobileIndex = headers.indexOf('الموبايل/واتساب');
    const sourceIndex = headers.indexOf('المصدر');
    const statusIndex = headers.indexOf('حالة التوثيق');

    expect([phoneIndex, mobileIndex, sourceIndex, statusIndex].every((index) => index >= 0)).toBe(true);

    const invalidVerifiedRows = lines.slice(1).filter((line) => {
      const columns = line.split('\\t');
      if (columns[statusIndex] !== 'verified') return false;
      const hasPublishedPhone = [columns[phoneIndex], columns[mobileIndex]].some(
        (value) => Boolean(value?.trim()) && value !== '—' && value !== 'مفيش رقم منشور',
      );
      return !hasPublishedPhone || !Boolean(columns[sourceIndex]?.trim());
    });

    expect(invalidVerifiedRows).toEqual([]);
  });
});
