import { describe, expect, it } from 'vitest';
import { MENOUFIA_REAL_ESTATE_COVERAGE_ROWS } from './menoufiaRealEstateCoverage';
import { MENOUFIA_REAL_ESTATE_LEADS } from './menoufiaRealEstateLeads';

/**
 * The Menoufia real-estate line keeps growing as markaz are re-cut and units gain rows, so
 * the counts below are the state of the file today, read from it rather than typed by hand.
 * The shape assertions are what keep it honest: a verified row proves itself with a phone and
 * a Maps URL that repeats in its source column, and the coverage matrix still covers the
 * twelve units by the five types.
 */
const COLUMNS = 13;
const STATUS = 9;
const PHONE = 5;
const PLACE_URL = 6;
const SOURCE_URL = 10;
const CELL_STATE = 4;

const cell = (row: string[], index: number) => row[index] ?? '';
const rows = MENOUFIA_REAL_ESTATE_LEADS.map((line) => line.split('\t'));
const verified = rows.filter((row) => cell(row, STATUS) === 'verified');
const cells = MENOUFIA_REAL_ESTATE_COVERAGE_ROWS.filter((row) => cell(row, 0) === 'خلية');

describe('the Menoufia real-estate dataset', () => {
  it('gives every row the column count the import expects', () => {
    expect(rows).toHaveLength(134);
    expect(rows.filter((row) => row.length !== COLUMNS)).toEqual([]);
  });

  it('backs every verified row with a phone and a Maps URL that repeats in its source column', () => {
    expect(verified).toHaveLength(54);
    const unproven = verified.filter(
      (row) =>
        !cell(row, PLACE_URL).startsWith('http') ||
        cell(row, PLACE_URL) !== cell(row, SOURCE_URL) ||
        cell(row, PHONE).trim().length === 0,
    );
    expect(unproven.map((row) => cell(row, 0))).toEqual([]);
  });

  it('labels every row verified or candidate', () => {
    expect(rows.filter((row) => !['verified', 'candidate'].includes(cell(row, STATUS)))).toEqual([]);
  });

  it('keeps the coverage matrix at twelve units by five types, each cell stated', () => {
    expect(cells).toHaveLength(60);
    expect(new Set(cells.map((row) => cell(row, 1))).size).toBe(12);
    expect(cells.filter((row) => cell(row, CELL_STATE).trim().length === 0)).toEqual([]);
  });
});
