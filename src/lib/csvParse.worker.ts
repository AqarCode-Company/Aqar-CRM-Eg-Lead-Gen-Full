import Papa, { type ParseResult } from 'papaparse';
import type { CsvParseOptions, CsvParseResult } from './csvParse';

self.onmessage = (event: MessageEvent<{ text: string; options: CsvParseOptions }>) => {
  const { text, options } = event.data;
  try {
    const fields: string[] = [];
    const rows: Array<Record<string, string>> = [];
    Papa.parse<Record<string, string>>(text, {
      ...options,
      chunk: (result: ParseResult<Record<string, string>>) => {
        if (fields.length === 0) fields.push(...(result.meta.fields ?? []));
        rows.push(...result.data);
        const progress = text.length > 0 ? Math.min(0.95, result.meta.cursor / text.length) : 0.95;
        (self as unknown as Worker).postMessage({ type: 'progress', progress });
      },
      complete: () => {
        const result: CsvParseResult = { fields, rows };
        (self as unknown as Worker).postMessage({ type: 'result', result });
      },
      error: (error: Error) => {
        (self as unknown as Worker).postMessage({ type: 'error', error: error.message || 'CSV parsing failed' });
      },
    });
  } catch (error) {
    (self as unknown as Worker).postMessage({
      type: 'error',
      error: error instanceof Error ? error.message : 'CSV parsing failed',
    });
  }
};
