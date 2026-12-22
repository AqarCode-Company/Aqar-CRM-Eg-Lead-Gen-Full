import Papa from 'papaparse';

/**
 * CSV parsing for the import screens.
 *
 * A large sheet parsed on the main thread freezes the page while it runs: no spinner, no
 * scroll, no cancel. This runs the same Papa.parse call inside a module worker when the
 * platform has one, and parses on the main thread only when no worker can be created at all.
 *
 * The two situations are not the same, and the caller sees them differently:
 *
 * - No worker available - the tests, a browser without module workers, a page whose content
 *   security policy blocks the script. The parse happens on the main thread and the caller gets
 *   the rows. A slower import is still an import.
 * - A worker that was created and then failed. The promise rejects with the worker's error. It
 *   is never retried on the main thread, because the caller would be told the parse succeeded
 *   while the work silently moved onto the UI thread - the one place the worker exists to keep
 *   it off - and a real failure would reach the screen as a successful import.
 */
export interface CsvParseOptions {
  header: true;
  skipEmptyLines: boolean | 'greedy';
  delimitersToGuess?: string[];
}

export interface CsvParseResult {
  fields: string[];
  rows: Array<Record<string, string>>;
}

const abortError = () => new DOMException('The operation was aborted.', 'AbortError');

function parseOnMainThread(text: string, options: CsvParseOptions): CsvParseResult {
  const parsed = Papa.parse<Record<string, string>>(text, options);
  return { fields: parsed.meta.fields ?? [], rows: parsed.data };
}

function parseOnMainThreadWithProgress(
  text: string,
  options: CsvParseOptions,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): CsvParseResult {
  const result = parseOnMainThread(text, options);
  if (signal?.aborted) throw abortError();
  onProgress?.(1);
  return result;
}

/**
 * The worker, or null when this environment has none at all. A construction failure - no module
 * worker support, a policy that blocks the script - means there is no worker to fail later, so it
 * belongs to the fallback case rather than the error case.
 */
function createWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./csvParse.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
}

export async function parseCsvOffMainThread(
  text: string,
  options: CsvParseOptions,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<CsvParseResult> {
  if (signal?.aborted) throw abortError();
  const worker = createWorker();
  if (!worker) return parseOnMainThreadWithProgress(text, options, signal, onProgress);

  try {
    return await new Promise<CsvParseResult>((resolve, reject) => {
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
        | { type: 'result'; result: CsvParseResult }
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
        finish(() => reject(cause instanceof Error ? cause : new Error('CSV worker failed')));
      };
      worker.postMessage({ text, options });
      if (signal?.aborted) onAbort();
    });
  } catch (error) {
    // A cancelled parse is the abort, whatever the worker reported on its way out.
    if (signal?.aborted) throw abortError();
    throw error;
  }
}
