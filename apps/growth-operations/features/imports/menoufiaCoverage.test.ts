import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MENOUFIA_TRAVEL_LEADS_TSV } from './menoufiaTravelLeads';

const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
const table = (text: string) => text.split(/\r?\n/).filter(Boolean).map((line) => line.split('\t'));
const travel = table(MENOUFIA_TRAVEL_LEADS_TSV).slice(1);
const travelCoverage = table(read('./menoufiaTravelCoverage.tsv')).filter((row) => row[0] === 'خلية');
const master = table(read('./menoufiaCoverage.tsv'));
const closed = (state: string | undefined) => (state ?? '').startsWith('مقفولة') || (state ?? '').startsWith('صفر');

describe('Menoufia coverage reconciliation', () => {
  it('requires a complete phone for every verified travel lead', () => {
    const digits = (value: string | undefined) => (value ?? '').replace(/\D/g, '').replace(/^0020/, '0').replace(/^20(?=\d{9,10}$)/, '0');
    for (const row of travel.filter((entry) => (entry[14] ?? '').trim() === 'verified')) {
      const phones = [digits(row[4]), digits(row[5])].filter(Boolean);
      expect(
        phones.some((phone) => phone.startsWith('01') ? phone.length === 11 : phone.startsWith('0') && phone.length === 10),
        row[0],
      ).toBe(true);
    }
  });

  it('counts verified travel rows within each distinct city or markaz', () => {
    expect(travelCoverage).toHaveLength(72);
    for (const cell of travelCoverage) {
      const rows = travel.filter((row) => row[1] === cell[1] && row[2] === cell[2]);
      const verified = rows.filter((row) => (row[14] ?? '').trim() === 'verified').length;
      expect(Number(cell[4]), cell[1] + ' / ' + cell[2]).toBe(verified);
      if (verified) expect(cell[3]).toMatch(/^مقفولة/);
      else if (rows.length) expect(cell[3]).toMatch(/^مفتوحة/);
    }
  });

  it('matches the master travel cells and its closed/open summary', () => {
    const cells = master.filter((row) => row[0] === 'خلية');
    expect(cells).toHaveLength(264);
    for (const cell of travelCoverage) {
      const match = cells.find((row) => row[1] === cell[1] && row[2] === cell[2] && row[3] === 'السفر');
      expect(match, cell[1] + ' / ' + cell[2]).toBeDefined();
      expect(match?.[5]).toBe(cell[4]);
      expect(closed(match?.[4] ?? '')).toBe(closed(cell[3]));
    }
    const summary = master.find((row) => row[0] === 'بيان');
    expect(summary?.[4]).toBe('مقفولة ' + cells.filter((row) => closed(row[4])).length + ' · مفتوحة ' + cells.filter((row) => !closed(row[4])).length);

    const sectorSummary = ['الإقامة', 'السفر', 'العقارات', 'القاعات والمناسبات']
      .map((sector) => {
        const sectorCells = cells.filter((row) => row[3] === sector);
        return sector + ' ' + sectorCells.filter((row) => closed(row[4])).length + '/' + sectorCells.length;
      })
      .join(' · ');
    expect(summary?.[6]).toBe(sectorSummary);
  });
});
