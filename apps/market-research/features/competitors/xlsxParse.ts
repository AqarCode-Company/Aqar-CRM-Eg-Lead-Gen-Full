import { readSheet } from './xlsxSheet';

export interface XlsxParseResult {
  sheetNames: string[];
  activeSheet: string;
  headers: string[];
  rows: Array<Record<string, string>>;
}

/**
 * Workbook parsing for the import screens, on the same terms as `csvParse`: the parse runs in a
 * module worker when the platform has one, and on the main thread only when no worker can be
 * created at all. A worker that was created and then failed rejects with the worker's error
 * instead of being retried on the main thread, so the caller never mistakes a dead worker for a
 * successful import.
 */

async function parseOnMainThread(buffer: ArrayBuffer, requestedSheet?: string): Promise<XlsxParseResult> {
  const xlsx = await import('xlsx');
  const workbook = xlsx.read(buffer.slice(0), { type: 'array' });
  const activeSheet = requestedSheet && workbook.SheetNames.includes(requestedSheet)
    ? requestedSheet
    : workbook.SheetNames[0];
  if (!activeSheet) return { sheetNames: [], activeSheet: 'Sheet1', headers: [], rows: [] };
  return readSheet(workbook, activeSheet, xlsx);
}

/** The worker, or null when this environment has none at all - the case the main thread is for. */
function createWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./xlsxParse.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
}

/** Parse workbook data in a module worker with best-effort cancellation and progress. */
export async function parseXlsxOffMainThread(
  buffer: ArrayBuffer,
  requestedSheet?: string,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<XlsxParseResult> {
  const abortError = () => new DOMException('The operation was aborted.', 'AbortError');
  if (signal?.aborted) throw abortError();
  const worker = createWorker();
  if (!worker) {
    const result = await parseOnMainThread(buffer, requestedSheet);
    if (signal?.aborted) throw abortError();
    onProgress?.(1);
    return result;
  }
  try {
    return await new Promise<XlsxParseResult>((resolve, reject) => {
      let settled = false;
      const finish = (callback: () => void) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        worker.terminate();
        callback();
      };
      const onAbort = () => finish(() => reject(abortError()));
      signal?.addEventListener('abort', onAbort, { once: true });
      worker.onmessage = (event: MessageEvent<
        | { type: 'progress'; progress: number }
        | { type: 'result'; result: XlsxParseResult }
        | { type: 'error'; error: string }
      >) => {
        switch (event.data.type) {
          case 'progress':
            onProgress?.(event.data.progress);
            break;
          case 'error': {
            const message = event.data.error;
            finish(() => reject(new Error(message)));
            break;
          }
          case 'result': {
            const result = event.data.result;
            onProgress?.(1);
            finish(() => resolve(result));
            break;
          }
        }
      };
      worker.onerror = (event: ErrorEvent) => {
        const cause = event?.error;
        finish(() => reject(cause instanceof Error ? cause : new Error('XLSX worker failed')));
      };
      const transferable = buffer.slice(0);
      worker.postMessage({ buffer: transferable, requestedSheet }, [transferable]);
      if (signal?.aborted) onAbort();
    });
  } catch (error) {
    // A cancelled parse is the abort, whatever the worker reported on its way out.
    if (signal?.aborted) throw abortError();
    throw error;
  }
}
