import * as XLSX from 'xlsx';
import type { XlsxParseResult } from './xlsxParse';

self.onmessage = (event: MessageEvent<{ buffer: ArrayBuffer; requestedSheet?: string }>) => {
  try {
    (self as unknown as Worker).postMessage({ type: 'progress', progress: 0.05 });
    const workbook = XLSX.read(event.data.buffer, { type: 'array' });
    (self as unknown as Worker).postMessage({ type: 'progress', progress: 0.65 });
    const activeSheet = event.data.requestedSheet && workbook.SheetNames.includes(event.data.requestedSheet)
      ? event.data.requestedSheet
      : workbook.SheetNames[0];
    if (!activeSheet) {
      (self as unknown as Worker).postMessage({
        type: 'result',
        result: { sheetNames: [], activeSheet: 'Sheet1', headers: [], rows: [] } satisfies XlsxParseResult,
      });
      return;
    }
    const sheet = workbook.Sheets[activeSheet];
    if (!sheet) {
      (self as unknown as Worker).postMessage({
        type: 'result',
        result: { sheetNames: [], activeSheet: 'Sheet1', headers: [], rows: [] } satisfies XlsxParseResult,
      });
      return;
    }
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    const headersSet = new Set<string>();
    for (const row of rawRows.slice(0, 10)) {
      for (const key of Object.keys(row)) headersSet.add(key);
    }
    const rows = rawRows.map((row) => {
      const clean: Record<string, string> = {};
      for (const [key, value] of Object.entries(row)) {
        clean[key] = value === null || value === undefined ? '' : String(value).trim();
      }
      return clean;
    });
    const result: XlsxParseResult = {
      sheetNames: workbook.SheetNames,
      activeSheet,
      headers: [...headersSet],
      rows,
    };
    (self as unknown as Worker).postMessage({ type: 'result', result });
  } catch (error) {
    (self as unknown as Worker).postMessage({ type: 'error', error: error instanceof Error ? error.message : 'XLSX parsing failed' });
  }
};
