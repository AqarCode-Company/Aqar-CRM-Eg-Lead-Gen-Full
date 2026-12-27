import * as XLSX from 'xlsx';
import type { XlsxParseResult } from './xlsxParse';
import { readSheet } from './xlsxSheet';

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
    const result = readSheet(workbook, activeSheet, XLSX);
    (self as unknown as Worker).postMessage({ type: 'result', result });
  } catch (error) {
    (self as unknown as Worker).postMessage({ type: 'error', error: error instanceof Error ? error.message : 'XLSX parsing failed' });
  }
};
