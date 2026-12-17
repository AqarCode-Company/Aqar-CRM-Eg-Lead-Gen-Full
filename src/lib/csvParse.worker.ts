import Papa from 'papaparse';
import type { CsvParseOptions, CsvParseResult } from './csvParse';

self.onmessage = (event: MessageEvent<{ text: string; options: CsvParseOptions }>) => {
  const { text, options } = event.data;
  try {
    const parsed = Papa.parse<Record<string, string>>(text, options);
    const result: CsvParseResult = { fields: parsed.meta.fields ?? [], rows: parsed.data };
    (self as unknown as Worker).postMessage(result);
  } catch (error) {
    (self as unknown as Worker).postMessage({
      fields: [],
      rows: [],
      error: error instanceof Error ? error.message : 'csv parse failed',
    });
  }
};
