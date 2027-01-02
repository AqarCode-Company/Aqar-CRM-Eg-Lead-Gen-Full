import { describe, expect, it } from 'vitest';
import { parsePastedTableText } from './importService';
import { DAKAHLIA_TRAVEL_LEADS_TSV } from './dakahliaTravelLeads';

/**
 * The Gharbia travel dataset keeps growing as cells are re-cut and units gain rows,
 * so nothing here counts columns or rows by hand. The test holds the shape together:
 * a header and rows that agree, plus the columns the import cannot work without.
 */
describe('the Dakahlia travel dataset', () => {
  it('parses with a header and rows that agree on the column count, keeping the columns the import needs', async () => {
    const lines = DAKAHLIA_TRAVEL_LEADS_TSV.split('\n').filter((line) => line.trim().length > 0);
    const headerLine = lines[0] ?? '';
    const dataLines = lines.slice(1);
    const parsed = await parsePastedTableText(DAKAHLIA_TRAVEL_LEADS_TSV);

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
