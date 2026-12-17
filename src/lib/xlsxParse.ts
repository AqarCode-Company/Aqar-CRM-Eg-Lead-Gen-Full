import type { WorkBook } from 'xlsx';

export interface XlsxParseResult {
  sheetNames: string[];
  activeSheet: string;
  headers: string[];
  rows: Array<Record<string, string>>;
}

function extractSheet(workbook: WorkBook, sheetName: string, xlsx: typeof import('xlsx')): XlsxParseResult {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error('The selected worksheet could not be found.');
  const rawRows = xlsx.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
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
  return { sheetNames: workbook.SheetNames, activeSheet: sheetName, headers: [...headersSet], rows };
}

async function parseOnMainThread(buffer: ArrayBuffer, requestedSheet?: string): Promise<XlsxParseResult> {
  const xlsx = await import('xlsx');
  const workbook = xlsx.read(buffer.slice(0), { type: 'array' });
  const activeSheet = requestedSheet && workbook.SheetNames.includes(requestedSheet)
    ? requestedSheet
    : workbook.SheetNames[0];
  if (!activeSheet) return { sheetNames: [], activeSheet: 'Sheet1', headers: [], rows: [] };
  return extractSheet(workbook, activeSheet, xlsx);
}

/** Parse workbook data in a module worker; keep a safe fallback for unsupported runtimes. */
export async function parseXlsxOffMainThread(
  buffer: ArrayBuffer,
  requestedSheet?: string,
): Promise<XlsxParseResult> {
  if (typeof Worker === 'undefined') return parseOnMainThread(buffer, requestedSheet);
  try {
    return await new Promise<XlsxParseResult>((resolve, reject) => {
      const worker = new Worker(new URL('./xlsxParse.worker.ts', import.meta.url), { type: 'module' });
      const finish = (callback: () => void) => {
        worker.terminate();
        callback();
      };
      worker.onmessage = (event: MessageEvent<XlsxParseResult & { error?: string }>) => {
        finish(() => event.data?.error
          ? reject(new Error(event.data.error))
          : resolve(event.data));
      };
      worker.onerror = () => finish(() => reject(new Error('XLSX worker failed')));
      const transferable = buffer.slice(0);
      worker.postMessage({ buffer: transferable, requestedSheet }, [transferable]);
    });
  } catch {
    return parseOnMainThread(buffer, requestedSheet);
  }
}
