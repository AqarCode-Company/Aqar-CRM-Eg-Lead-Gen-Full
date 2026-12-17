/**
 * Collection tools: one page at a time, read for what it says and for the contact fields it
 * exposes. Nothing is stored here; the answer is shown and the owner decides what to do with it.
 */
import { callApi } from './pgClient';

export interface FoundField {
  key: string;
  label: string;
  value: string;
  quote: string;
}

export type FetchOutcome =
  | {
      ok: true;
      url: string;
      statusCode: number;
      observedAt: string;
      characters: number;
      text: string;
      fields: FoundField[];
    }
  | {
      ok: false;
      url: string;
      reason: 'invalid_url' | 'not_public' | 'robots' | 'blocked' | 'http' | 'not_text' | 'network';
      detail: string;
      status_code: number | null;
    };

export async function fetchOnePage(url: string): Promise<FetchOutcome> {
  return callApi<FetchOutcome>('web-tool-fetch', { url });
}
