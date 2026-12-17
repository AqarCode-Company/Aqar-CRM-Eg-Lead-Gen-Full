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
): Promise<CsvParseResult> {
  if (typeof Worker === 'undefined') return parseOnMainThread(text, options);

  try {
    return await new Promise<CsvParseResult>((resolve, reject) => {
      const worker = new Worker(new URL('./csvParse.worker.ts', import.meta.url), {
        type: 'module',
      });
      const finish = (run: () => void) => {
        worker.terminate();
        run();
      };
      worker.onmessage = (event: MessageEvent<CsvParseResult & { error?: string }>) => {
        finish(() => {
          if (event.data?.error) reject(new Error(event.data.error));
          else resolve({ fields: event.data.fields ?? [], rows: event.data.rows ?? [] });
        });
      };
      worker.onerror = () => finish(() => reject(new Error('csv worker failed')));
      worker.postMessage({ text, options });
    });
  } catch {
    // A worker that cannot start must not cost the user the import.
    return parseOnMainThread(text, options);
  }
}
