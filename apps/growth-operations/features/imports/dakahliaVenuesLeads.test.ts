import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePastedTableText } from './importService';

/**
 * The Dakahlia venues dataset grows as units are scanned, so nothing here counts rows by
 * hand. The data lives in dakahliaVenues-1.tsv .. dakahliaVenues-9.tsv (split so no file in
 * this folder goes over 40 KB); each part opens with a "الجزء X من Y" title line and repeats
 * the header, so a part can be read on its own. The test holds the shape together across the
 * parts: one header, rows that agree on the column count, and the columns the import needs.
 */
const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');

const parts = [
  'dakahliaVenues-1.tsv',
  'dakahliaVenues-2.tsv',
  'dakahliaVenues-3.tsv',
  'dakahliaVenues-4.tsv',
  'dakahliaVenues-5.tsv',
  'dakahliaVenues-6.tsv',
  'dakahliaVenues-7.tsv',
  'dakahliaVenues-8.tsv',
  'dakahliaVenues-9.tsv',
].map((name) =>
  read(name)
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .slice(1),
);

const headerLine = parts[0]?.[0] ?? '';
const dataLines = parts.flatMap((lines) => lines.slice(1));
const dataset = [headerLine, ...dataLines].join('\n');

describe('the Dakahlia venues dataset', () => {
  it('parses with one header and rows that agree on the column count, keeping the columns the import needs', async () => {
    const headerColumnCount = headerLine.split('\t').length;
    expect(headerColumnCount).toBe(16);

    for (const lines of parts) {
      expect(lines[0]).toBe(headerLine);
      const ragged = lines.slice(1).filter((line) => line.split('\t').length !== headerColumnCount);
      expect(ragged).toEqual([]);
    }

    const parsed = await parsePastedTableText(dataset);
    expect(parsed.headers).toHaveLength(headerColumnCount);
    expect(parsed.rows).toHaveLength(dataLines.length);

    for (const column of ['الاسم', 'المنطقة/الحي', 'النوع', 'التليفون', 'المصدر', 'حالة التوثيق']) {
      expect(parsed.headers).toContain(column);
    }
  });
});
