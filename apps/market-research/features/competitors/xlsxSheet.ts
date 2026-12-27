import type { WorkBook, WorkSheet } from 'xlsx';
import type { XlsxParseResult } from './xlsxParse';

type Xlsx = typeof import('xlsx');

/**
 * What a linked column's address column is called: the header, then this.
 *
 * A linked cell shows its text and hides its address, so a source written as a titled link arrives
 * as a page title. The address becomes a column of its own, which the mapping screen shows.
 */
export const LINK_COLUMN_SUFFIX = ' (رابط)';

const isWebAddress = (value: string): boolean => /^https?:\/\/\S+$/i.test(value);

/** The sheet with every linked cell holding its address, and every other cell below the header gone. */
function addressesOnly(sheet: WorkSheet, xlsx: Xlsx): WorkSheet {
  const addresses: WorkSheet = { '!ref': sheet['!ref'] };
  const headerRow = xlsx.utils.decode_range(sheet['!ref'] ?? 'A1').s.r;
  for (const [at, cell] of Object.entries(sheet)) {
    if (at.startsWith('!')) continue;
    if (xlsx.utils.decode_cell(at).r === headerRow) {
      addresses[at] = cell;
      continue;
    }
    const target = String(cell?.l?.Target ?? '').trim();
    if (isWebAddress(target) && String(cell.v ?? '').trim() !== target) addresses[at] = { t: 's', v: target };
  }
  return addresses;
}

const textOf = (value: unknown): string => (value === null || value === undefined ? '' : String(value).trim());

/** One worksheet as text rows, read the same way in the worker and on the main thread. */
export function readSheet(workbook: WorkBook, sheetName: string, xlsx: Xlsx): XlsxParseResult {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error('The selected worksheet could not be found.');
  const rawRows = xlsx.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  // Blank rows are left out of both readings, so the two are matched by the row's own number.
  const addressRows = new Map<unknown, Record<string, unknown>>();
  for (const row of xlsx.utils.sheet_to_json<Record<string, unknown>>(addressesOnly(sheet, xlsx))) {
    addressRows.set(row.__rowNum__, row);
  }

  const headers = new Set<string>();
  for (const row of rawRows.slice(0, 10)) {
    for (const key of Object.keys(row)) headers.add(key);
  }
  const linked = new Set<string>();
  for (const row of addressRows.values()) {
    for (const key of Object.keys(row)) if (headers.has(key)) linked.add(key);
  }

  const rows = rawRows.map((row) => {
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(row)) clean[key] = textOf(value);
    const addresses = addressRows.get(row.__rowNum__);
    for (const key of linked) clean[key + LINK_COLUMN_SUFFIX] = textOf(addresses?.[key]);
    return clean;
  });
  return {
    sheetNames: workbook.SheetNames,
    activeSheet: sheetName,
    headers: [...headers].flatMap((header) => (linked.has(header) ? [header, header + LINK_COLUMN_SUFFIX] : [header])),
    rows,
  };
}
