import { describe, expect, it } from 'vitest';
import { parsePastedTableText, suggestColumnMapping } from './importService';
import { CAIRO_HOSPITALITY_LEADS_TSV } from './cairoHospitalityLeads';

/**
 * The Cairo hospitality dataset grows by the batch and its headers have been reworded more
 * than once. Two failures matter here and neither is visible from a row count: a column that
 * the importer silently drops, and a row whose cell count drifted.
 *
 * The Google rating and its review count are the columns the sales pitch rests on, so this
 * test pins both spellings to the CRM fields they must reach, and then proves the values
 * actually arrive on a real row of the shipped export.
 */
describe('the Cairo hospitality dataset', () => {
  it('parses with a header and rows that agree on the column count', async () => {
    const lines = CAIRO_HOSPITALITY_LEADS_TSV.split('\n').filter((line) => line.trim().length > 0);
    const headerLine = lines[0] ?? '';
    const dataLines = lines.slice(1);
    const parsed = await parsePastedTableText(CAIRO_HOSPITALITY_LEADS_TSV);

    const headerColumnCount = headerLine.split('\t').length;
    expect(headerColumnCount).toBeGreaterThan(1);
    const ragged = dataLines.filter((line) => line.split('\t').length !== headerColumnCount);
    expect(ragged).toEqual([]);
    expect(parsed.headers).toHaveLength(headerColumnCount);
    expect(parsed.rows).toHaveLength(dataLines.length);
  });

  it('maps both Google column spellings to the CRM fields instead of dropping them', async () => {
    const parsed = await parsePastedTableText(CAIRO_HOSPITALITY_LEADS_TSV);
    const mapping = suggestColumnMapping(parsed.headers);

    expect(mapping['تقييم Google']).toBe('googleRating');
    expect(mapping['عدد تقييمات Google']).toBe('reviewCount');
    // The older spellings must keep working: rows and templates predate the rename.
    expect(suggestColumnMapping(['التقييم (Google)'])['التقييم (Google)']).toBe('googleRating');
    expect(suggestColumnMapping(['عدد المراجعات'])['عدد المراجعات']).toBe('reviewCount');
    // The other platforms' columns have no CRM field and must not be stolen by the Google ones.
    expect(mapping['درجة Booking']).toBe('ignore');
    expect(mapping['تقييم Tripadvisor']).toBe('ignore');
    expect(mapping['عدد تقييمات Tripadvisor']).toBe('ignore');
  });

  it('carries a real row\'s Google rating and review count through the import', async () => {
    const parsed = await parsePastedTableText(CAIRO_HOSPITALITY_LEADS_TSV);
    const row = parsed.rows.find((candidate) => candidate['الاسم'] === 'Gamaleya Boutique Hotel');

    expect(row).toBeDefined();
    expect(row?.['تقييم Google']).toBe('4.7');
    expect(row?.['عدد تقييمات Google']).toBe('133');

    const withGoogle = parsed.rows.filter((candidate) => /^\d+(\.\d+)?$/.test((candidate['تقييم Google'] ?? '').trim()));
    expect(withGoogle.length).toBeGreaterThan(0);
  });
});
