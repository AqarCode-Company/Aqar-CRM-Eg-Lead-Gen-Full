import { describe, expect, it } from 'vitest';
import { parsePastedTableText } from './importService';
import { DAKAHLIA_VENUES_LEADS_TSV } from './dakahliaVenuesLeads';

/**
 * The Dakahlia venues dataset grows as units are scanned, so nothing here counts
 * rows by hand. The test holds the shape together: a header and rows that agree on
 * the column count, plus the columns the import cannot work without.
 */
describe('the Dakahlia venues dataset', () => {
  it('parses with a header and rows that agree on the column count, keeping the columns the import needs', async () => {
    const lines = DAKAHLIA_VENUES_LEADS_TSV.split('\n').filter((line) => line.trim().length > 0);
    const headerLine = lines[0] ?? '';
    const dataLines = lines.slice(1);
    const parsed = await parsePastedTableText(DAKAHLIA_VENUES_LEADS_TSV);

    const headerColumnCount = headerLine.split('\t').length;
    expect(headerColumnCount).toBe(16);
    const ragged = dataLines.filter((line) => line.split('\t').length !== headerColumnCount);
    expect(ragged).toEqual([]);
    expect(parsed.headers).toHaveLength(headerColumnCount);
    expect(parsed.rows).toHaveLength(dataLines.length);

    for (const column of ['الاسم', 'المنطقة/الحي', 'النوع', 'التليفون', 'المصدر', 'حالة التوثيق']) {
      expect(parsed.headers).toContain(column);
    }
  });
});
