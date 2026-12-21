import { parseCsvOffMainThread } from './csvParse';
import { parseXlsxOffMainThread } from './xlsxParse';
import { sha256Hex } from './firestoreHelpers';

export interface ParsedSpreadsheetData {
  sourceType: 'xlsx' | 'csv' | 'google_sheets';
  fileName: string;
  fileHash: string;
  sheetNames: string[];
  activeSheet: string;
  headers: string[];
  rows: Array<Record<string, string>>;
  workbookBuffer?: ArrayBuffer;
}
export const MAX_IMPORT_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 50_000;
const MAX_PASTED_IMPORT_CHARS = 5 * 1024 * 1024;

function assertImportRowLimit(rows: Array<unknown>): void {
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new Error(`This import contains ${rows.length.toLocaleString('en-US')} rows. The current limit is ${MAX_IMPORT_ROWS.toLocaleString('en-US')} rows per import.`);
  }
}

function throwIfImportAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
}

const SPREADSHEET_EXTENSIONS = ['xlsx', 'xls', 'csv'];
const SPREADSHEET_MIME = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/csv',
  'text/plain',
  'application/octet-stream',
  '',
];

/** A picker's `accept` is a hint; this is the check. */
export function assertSpreadsheetFileType(file: { name: string; type?: string }): void {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!SPREADSHEET_EXTENSIONS.includes(ext)) {
    throw new Error('صيغة الملف غير مدعومة. المسموح: xlsx أو xls أو csv');
  }
  const mime = (file.type ?? '').toLowerCase();
  if (!SPREADSHEET_MIME.includes(mime)) {
    throw new Error('نوع الملف لا يطابق جدول بيانات');
  }
}

export async function parseSpreadsheetFile(
  file: File,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<ParsedSpreadsheetData> {
  if (file.size > MAX_IMPORT_FILE_SIZE_BYTES) {
    throw new Error('The selected file is larger than the 25 MB import limit.');
  }
  assertSpreadsheetFileType(file);
  throwIfImportAborted(signal);
  onProgress?.(0.05);
  const ext = file.name.split('.').pop()?.toLowerCase();
  const buffer = await file.arrayBuffer();
  throwIfImportAborted(signal);
  onProgress?.(0.12);
  const hashArr = await crypto.subtle.digest('SHA-256', buffer);
  const fileHash = Array.from(new Uint8Array(hashArr))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  onProgress?.(0.2);

  if (ext === 'csv') {
    const text = new TextDecoder('utf-8').decode(buffer);
    const parsed = await parseCsvOffMainThread(text, { header: true, skipEmptyLines: true }, signal,
      (progress) => onProgress?.(0.2 + progress * 0.78));
    throwIfImportAborted(signal);
    assertImportRowLimit(parsed.rows);
    const headers = parsed.fields;
    const rows = parsed.rows.map((r) => cleanRowObject(r));
    onProgress?.(1);
    return {
      sourceType: 'csv',
      fileName: file.name,
      fileHash,
      sheetNames: ['Sheet1'],
      activeSheet: 'Sheet1',
      headers,
      rows,
    };
  }

  const parsed = await parseXlsxOffMainThread(buffer, undefined, signal,
    (progress) => onProgress?.(0.2 + progress * 0.78));
  throwIfImportAborted(signal);
  assertImportRowLimit(parsed.rows);
  onProgress?.(1);
  return {
    sourceType: 'xlsx',
    fileName: file.name,
    fileHash,
    sheetNames: parsed.sheetNames,
    activeSheet: parsed.activeSheet,
    headers: parsed.headers,
    rows: parsed.rows,
    workbookBuffer: buffer,
  };
}

export async function switchWorkbookSheet(
  data: ParsedSpreadsheetData,
  sheetName: string,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<ParsedSpreadsheetData> {
  if (!data.workbookBuffer || !data.sheetNames.includes(sheetName)) return data;
  throwIfImportAborted(signal);
  const parsed = await parseXlsxOffMainThread(data.workbookBuffer, sheetName, signal, onProgress);
  throwIfImportAborted(signal);
  assertImportRowLimit(parsed.rows);
  return {
    ...data,
    activeSheet: parsed.activeSheet,
    headers: parsed.headers,
    rows: parsed.rows,
  };
}

function cleanRowObject(row: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = v === null || v === undefined ? '' : String(v).trim();
  }
  return out;
}

export async function fetchPublicGoogleSheet(
  url: string,
  idToken: string,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<ParsedSpreadsheetData> {
  throwIfImportAborted(signal);
  const resp = await fetch(process.env.NEXT_PUBLIC_SHEETS_API_URL || '/api/sheets/fetch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ url }),
    signal,
  });

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Failed to fetch Google Sheet (${resp.status})`);
  }

  const payload = (await resp.json()) as { csv: string; title: string };
  if (payload.csv.length > MAX_IMPORT_FILE_SIZE_BYTES) {
    throw new Error('The selected Google Sheet is larger than the 25 MB import limit.');
  }
  throwIfImportAborted(signal);
  onProgress?.(0.2);
  const fileHash = await sha256Hex(payload.csv);
  const parsed = await parseCsvOffMainThread(payload.csv, {
    header: true,
    skipEmptyLines: true,
  }, signal, (progress) => onProgress?.(0.2 + progress * 0.78));
  throwIfImportAborted(signal);
  assertImportRowLimit(parsed.rows);
  onProgress?.(1);

  return {
    sourceType: 'google_sheets',
    fileName: payload.title || 'Google Sheet',
    fileHash,
    sheetNames: ['Sheet1'],
    activeSheet: 'Sheet1',
    headers: parsed.fields,
    rows: parsed.rows.map((r) => cleanRowObject(r)),
  };
}

export async function parsePastedTableText(
  rawText: string,
  fileName = 'Pasted Table Data',
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<ParsedSpreadsheetData> {
  const trimmed = rawText.trim();
  if (!trimmed) throw new Error('Pasted table text is empty.');
  if (trimmed.length > MAX_PASTED_IMPORT_CHARS) {
    throw new Error('Pasted table data is larger than the 5 MB limit.');
  }
  throwIfImportAborted(signal);
  onProgress?.(0.1);
  const fileHash = await sha256Hex(trimmed);
  const parsed = await parseCsvOffMainThread(trimmed, {
    header: true,
    skipEmptyLines: 'greedy',
    delimitersToGuess: ['\t', ',', ';', '|'],
  }, signal, (progress) => onProgress?.(0.2 + progress * 0.78));
  throwIfImportAborted(signal);
  assertImportRowLimit(parsed.rows);

  const headers = parsed.fields.map((h) => h.trim()).filter(Boolean);
  const firstHeader = headers[0];
  const rows = parsed.rows
    .map((r) => cleanRowObject(r))
    .filter((r) => {
      const nonEmptyValues = Object.values(r).filter((v) => v.length > 0);
      if (nonEmptyValues.length === 0) return false;
      if (firstHeader && !r[firstHeader] && nonEmptyValues.length <= 1) return false;
      return true;
    });

  if (headers.length === 0 || rows.length === 0) {
    throw new Error('Could not detect table columns and rows in pasted text.');
  }
  onProgress?.(1);
  return {
    sourceType: 'csv',
    fileName,
    fileHash,
    sheetNames: ['Pasted'],
    activeSheet: 'Pasted',
    headers,
    rows,
  };
}
