import { describe, expect, it } from 'vitest';
import { parsePastedTableText } from './importService';
import { CAIRO_VENUES_LEADS_TSV } from './cairoVenuesLeads';

/**
 * The venues dataset arrives from the research lane as a typed TSV and keeps growing: rows are
 * corrected, districts are re-cut, whole registries are appended. So nothing here counts columns
 * or rows by hand. The test holds the shape together instead - a header and rows that agree, and
 * the columns the import cannot work without - which stays true as the file grows and still fails
 * on a truncated row or a half-finished export.
 */
describe('the Cairo venues dataset', () => {
  it('parses with a header and rows that agree on the column count, keeping the columns the import needs', async () => {
    const lines = CAIRO_VENUES_LEADS_TSV.split('\n').filter((line) => line.trim().length > 0);
    const headerLine = lines[0] ?? '';
    const dataLines = lines.slice(1);
    const parsed = await parsePastedTableText(CAIRO_VENUES_LEADS_TSV);

    const headerColumnCount = headerLine.split('\t').length;
    expect(headerColumnCount).toBeGreaterThan(1);
    const ragged = dataLines.filter((line) => line.split('\t').length !== headerColumnCount);
    expect(ragged).toEqual([]);
    expect(parsed.headers).toHaveLength(headerColumnCount);
    expect(parsed.rows).toHaveLength(dataLines.length);

    for (const column of ['الاسم', 'الحي', 'المنطقة الإدارية', 'الهاتف', 'المصدر']) {
      expect(parsed.headers).toContain(column);
    }
  });
});
