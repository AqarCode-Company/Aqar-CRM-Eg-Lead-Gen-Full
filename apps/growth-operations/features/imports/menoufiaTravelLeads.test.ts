import { describe, expect, it } from 'vitest';
import { parsePastedTableText } from './importService';
import { MENOUFIA_TRAVEL_LEADS_TSV } from './menoufiaTravelLeads';

/**
 * The Menoufia travel dataset keeps growing as cells are re-cut and units gain rows,
 * so nothing here counts columns or rows by hand. The test holds the shape together:
 * a header and rows that agree, plus the columns the import cannot work without.
 */
describe('the Menoufia travel dataset', () => {
  it('parses with a header and rows that agree on the column count, keeping the columns the import needs', async () => {
    const lines = MENOUFIA_TRAVEL_LEADS_TSV.split('\n').filter((line) => line.trim().length > 0);
    const headerLine = lines[0] ?? '';
    const dataLines = lines.slice(1);
    const parsed = await parsePastedTableText(MENOUFIA_TRAVEL_LEADS_TSV);

    const headerColumnCount = headerLine.split('\t').length;
    expect(headerColumnCount).toBe(15);
    const ragged = dataLines.filter((line) => line.split('\t').length !== headerColumnCount);
    expect(ragged).toEqual([]);
    expect(parsed.headers).toHaveLength(headerColumnCount);
    expect(parsed.rows).toHaveLength(dataLines.length);

    for (const column of ['الاسم', 'المنطقة', 'النوع', 'التليفون', 'المصدر', 'حالة التوثيق']) {
      expect(parsed.headers).toContain(column);
    }

    const statusColumn = parsed.headers.indexOf('حالة التوثيق');
    expect(statusColumn).toBeGreaterThanOrEqual(0);
    expect(
      parsed.rows.filter((row) => !['verified', 'candidate'].includes((row[parsed.headers[statusColumn] ?? ''] ?? '').trim())),
    ).toEqual([]);
  });
});
