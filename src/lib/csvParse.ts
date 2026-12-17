import Papa from 'papaparse';

/**
 * CSV parsing for the import screens.
 *
 * A large sheet parsed on the main thread freezes the page while it runs: no spinner, no
 * scroll, no cancel. This runs the same Papa.parse call inside a module worker when the
 * platform has one, and falls back to the main thread where it does not - the tests, and any
 * environment without `Worker` - so the caller always gets the same shape back.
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

function parseOnMainThread(text: string, options: CsvParseOptions): CsvParseResult {
  const parsed = Papa.parse<Record<string, string>>(text, options);
  return { fields: parsed.meta.fields ?? [], rows: parsed.data };
}

export async function parseCsvOffMainThread(
  text: string,
  options: CsvParseOptions,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<CsvParseResult> {
  const abortError = () => new DOMException('The operation was aborted.', 'AbortError');
  if (signal?.aborted) throw abortError();
  if (typeof Worker === 'undefined') {
    const result = parseOnMainThread(text, options);
    if (signal?.aborted) throw abortError();
    onProgress?.(1);
    return result;
  }

  try {
    return await new Promise<CsvParseResult>((resolve, reject) => {
      const worker = new Worker(new URL('./csvParse.worker.ts', import.meta.url), { type: 'module' });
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
      worker.onerror = () => finish(() => reject(new Error('CSV worker failed')));
      worker.postMessage({ text, options });
      if (signal?.aborted) onAbort();
    });
  } catch (error) {
    if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw abortError();
    }
    const result = parseOnMainThread(text, options);
    if (signal?.aborted) throw abortError();
    onProgress?.(1);
    return result;
  }
}
