import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseXlsxOffMainThread } from './xlsxParse';

function makeWorkbook(): ArrayBuffer {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([
    { name: 'شركة ألف', city: 'القاهرة' },
    { name: 'شركة باء', city: 'الجيزة' },
  ]), 'Leads');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([
    { contact: 'أحمد', phone: '0100' },
  ]), 'Contacts');
  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

describe('XLSX parsing', () => {
  it('parses the first worksheet and preserves Arabic cell values', async () => {
    const result = await parseXlsxOffMainThread(makeWorkbook());
    expect(result.sheetNames).toEqual(['Leads', 'Contacts']);
    expect(result.activeSheet).toBe('Leads');
    expect(result.headers).toEqual(['name', 'city']);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({ name: 'شركة ألف', city: 'القاهرة' });
  });

  it('rejects an already-aborted parse before starting worker work', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(parseXlsxOffMainThread(makeWorkbook(), undefined, controller.signal))
      .rejects.toMatchObject({ name: 'AbortError' });
  });

  it('parses a requested worksheet without reparsing on the UI thread', async () => {
    const result = await parseXlsxOffMainThread(makeWorkbook(), 'Contacts');
    expect(result.activeSheet).toBe('Contacts');
    expect(result.headers).toEqual(['contact', 'phone']);
    expect(result.rows[0]).toMatchObject({ contact: 'أحمد', phone: '0100' });
  });

  it('falls back to the first worksheet for an unknown sheet name', async () => {
    const result = await parseXlsxOffMainThread(makeWorkbook(), 'Missing');
    expect(result.activeSheet).toBe('Leads');
  });

  it('gives the address behind a linked cell a column of its own, on the right row', async () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['المنافس', 'المصدر'],
      ['شركة ألف', 'صفحة الأسعار'],
      [],
      ['شركة باء', 'https://b.example/pricing'],
      ['شركة جيم', 'من غير رابط'],
    ]);
    sheet['B2'].l = { Target: 'https://a.example/pricing' };
    sheet['B4'].l = { Target: 'https://b.example/pricing' };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Leads');
    const result = await parseXlsxOffMainThread(XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);

    expect(result.headers).toEqual(['المنافس', 'المصدر', 'المصدر (رابط)']);
    expect(result.rows.map((row) => row['المصدر (رابط)'])).toEqual(['https://a.example/pricing', '', '']);
    expect(result.rows[0]?.['المصدر']).toBe('صفحة الأسعار');
  });
});
