import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePastedTableText } from './importService';
import { BEHEIRA_TRAVEL_LEADS_TSV } from './beheiraTravelLeads';

/**
 * Explicit comparator: the linter refuses a bare sort() because the default one compares
 * stringified elements, and the assertions below depend on the order being predictable.
 */
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The Beheira travel dataset keeps growing as units are scanned, so nothing
 * here counts rows by hand. The test holds the shape together: a header and rows
 * that agree on the column count, plus the columns the import cannot work without.
 */
describe('the Beheira travel dataset', () => {
  it('parses with a header and rows that agree on the column count, keeping the columns the import needs', async () => {
    const lines = BEHEIRA_TRAVEL_LEADS_TSV.split('\n').filter((line) => line.trim().length > 0);
    const headerLine = lines[0] ?? '';
    const dataLines = lines.slice(1);
    const parsed = await parsePastedTableText(BEHEIRA_TRAVEL_LEADS_TSV);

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

  it('does not classify email addresses or placeholders as published websites', () => {
    const lines = BEHEIRA_TRAVEL_LEADS_TSV.split(/\\r?\\n/).filter(Boolean).map((line) => line.split('\\t'));
    const headers = lines[0] ?? [];
    const websiteIndex = headers.indexOf('حالة الموقع');
    const emailIndex = headers.indexOf('إيميل');
    expect(websiteIndex).toBeGreaterThanOrEqual(0);
    expect(emailIndex).toBeGreaterThanOrEqual(0);

    const badWebsiteValues = lines.slice(1).filter((row) => {
      const status = row[websiteIndex] ?? '';
      if (!status.startsWith('موقع منشور:')) return false;
      const value = status.slice('موقع منشور:'.length).trim();
      return !/^(https?:\\/\\/|www\\.)[^@\\s|]+\\.[a-z]{2,}(?:\\/[^\\s|]*)?$/i.test(value);
    });
    const malformedEmails = lines.slice(1).filter((row) => {
      const email = (row[emailIndex] ?? '').trim();
      return email !== '' && email !== '—' && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email);
    });

    expect(badWebsiteValues).toEqual([]);
    expect(malformedEmails).toEqual([]);
  });

  it('keeps the five village chunks as machine-readable TSV with unique CAPMAS codes', () => {
    const expectedHeader = 'الوحدة\tالنوع\tتابع لـ\tالرمز الرسمي\tعدد الوحدات المحلية\tعدد القرى\tوحدة تغطية؟\tالمصدر';
    const villageRows: string[][] = [];
    for (let part = 1; part <= 5; part += 1) {
      const lines = readFileSync(join(process.cwd(), 'features', 'imports', `beheiraVillages-${part}.tsv`), 'utf8')
        .split(/\r?\n/)
        .filter(Boolean);
      expect(lines[0], `part ${part} header`).toBe(expectedHeader);
      for (const line of lines.slice(1)) villageRows.push(line.split('\t'));
    }

    expect(villageRows).toHaveLength(554);
    const codes = villageRows.map((row) => row[3]);
    expect(villageRows.every((row) => row.length === 8 && row[1] === 'قرية')).toBe(true);
    expect(codes.every((code) => /^\d{6}$/.test(code ?? ''))).toBe(true);
    expect(new Set(codes).size).toBe(554);
  });

  it('retains separate officially licensed travel companies even when ETAA lists a shared phone', () => {
    const lines = BEHEIRA_TRAVEL_LEADS_TSV.split(/\r?\n/).filter(Boolean).map((line) => line.split('\t'));
    const sharedPhoneRows = lines.slice(1).filter((row) => row[4] === '01030020098');

    expect(sharedPhoneRows.map((row) => row[0] ?? '').sort(byText)).toEqual(['بيت العرب للسياحة', 'نورداك ترافيل']);
    expect(sharedPhoneRows.map((row) => row[13]?.match(/licc=(\d+)/)?.[1] ?? '').sort(byText)).toEqual(['2066', '2225']);
  });

  it('keeps travel coverage cells synchronized with the lead rows and master matrix', () => {
    const readTsv = (file: string) =>
      readFileSync(new URL(file, import.meta.url), 'utf8')
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => line.split('\t'));
    const lines = BEHEIRA_TRAVEL_LEADS_TSV.split(/\r?\n/).filter(Boolean).map((line) => line.split('\t'));
    const headers = lines[0] ?? [];
    const nameIndex = headers.indexOf('الاسم');
    const unitIndex = headers.indexOf('المنطقة');
    const typeIndex = headers.indexOf('النوع');
    const statusIndex = headers.indexOf('حالة التوثيق');
    expect([nameIndex, unitIndex, typeIndex, statusIndex].every((index) => index >= 0)).toBe(true);

    const leads = lines.slice(1);
    const byCell = new Map<string, { total: number; verified: number }>();
    for (const row of leads) {
      const key = `${row[unitIndex]}\u0000${row[typeIndex]}`;
      const cell = byCell.get(key) ?? { total: 0, verified: 0 };
      cell.total += 1;
      if (row[statusIndex] === 'verified') cell.verified += 1;
      else expect(row[statusIndex]).toBe('candidate');
      byCell.set(key, cell);
    }

    const travelCells = readTsv('./beheiraTravelCoverage.tsv').filter((row) => row[0] === 'خلية');
    const masterCells = [
      ...readTsv('./beheiraCoverage-1.tsv'),
      ...readTsv('./beheiraCoverage-2.tsv'),
      ...readTsv('./beheiraCoverage-3.tsv'),
    ].filter((row) => row[0] === 'السفر');
    expect(travelCells).toHaveLength(186);
    expect(masterCells).toHaveLength(travelCells.length);

    for (const travelCell of travelCells) {
      const key = `${travelCell[1]}\u0000${travelCell[2]}`;
      const masterMatches = masterCells.filter((row) => `${row[1]}\u0000${row[2]}` === key);
      expect(masterMatches, key).toHaveLength(1);
      const masterCell = masterMatches[0] ?? [];
      const leadCounts = byCell.get(key) ?? { total: 0, verified: 0 };

      expect(Number(travelCell[4]), key).toBe(leadCounts.verified);
      expect(masterCell[4], key).toBe(travelCell[3]);
      expect(Number(masterCell[5]), key).toBe(leadCounts.total);
      expect(Number(masterCell[6]), key).toBe(leadCounts.verified);
      expect(masterCell[7], key).toBe(travelCell[5]);
      expect(masterCell[8], key).toBe(travelCell[6]);
      expect(masterCell[9], key).toBe(travelCell[7]);
    }
  });
});
