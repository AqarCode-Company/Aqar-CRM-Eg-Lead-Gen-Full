import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { parseXlsxOffMainThread } from './xlsxParse';

/**
 * The workbook path had the same defect as the CSV path: a worker that was created and then
 * failed had its rejection caught and the parse retried on the main thread, so the caller got a
 * workbook back and never learned the worker had died.
 */
class StubWorker {
  static instances: StubWorker[] = [];
  static behaviour: 'error-event' | 'error-message' | 'result' = 'error-event';
  static failOnConstruct = false;

  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  terminated = false;

  constructor() {
    if (StubWorker.failOnConstruct) throw new Error('module workers are not available here');
    StubWorker.instances.push(this);
  }

  postMessage() {
    queueMicrotask(() => {
      if (this.terminated) return;
      if (StubWorker.behaviour === 'error-event') {
        this.onerror?.({ error: new Error('worker blew up mid-parse') } as ErrorEvent);
        return;
      }
      if (StubWorker.behaviour === 'error-message') {
        this.onmessage?.({ data: { type: 'error', error: 'The workbook could not be read' } } as MessageEvent);
        return;
      }
      this.onmessage?.({
        data: {
          type: 'result',
          result: { sheetNames: ['Sheet1'], activeSheet: 'Sheet1', headers: ['a'], rows: [{ a: '1' }] },
        },
      } as MessageEvent);
    });
  }

  terminate() {
    this.terminated = true;
  }

  addEventListener() {}
  removeEventListener() {}
}

function tinyWorkbook(): ArrayBuffer {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['name', 'city'], ['Acme', 'Cairo']]), 'Sheet1');
  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

describe('workbook parsing when a worker fails', () => {
  beforeEach(() => {
    StubWorker.instances = [];
    StubWorker.behaviour = 'error-event';
    StubWorker.failOnConstruct = false;
    vi.stubGlobal('Worker', StubWorker as unknown as typeof Worker);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects with the error a worker raises instead of re-parsing on the main thread', async () => {
    await expect(parseXlsxOffMainThread(tinyWorkbook())).rejects.toThrow('worker blew up mid-parse');
    expect(StubWorker.instances).toHaveLength(1);
    expect(StubWorker.instances[0]?.terminated).toBe(true);
  });

  it('rejects with the message a worker posts as an error instead of re-parsing on the main thread', async () => {
    StubWorker.behaviour = 'error-message';
    await expect(parseXlsxOffMainThread(tinyWorkbook())).rejects.toThrow('The workbook could not be read');
  });

  it('still parses on the main thread when no worker can be created at all', async () => {
    StubWorker.failOnConstruct = true;
    const result = await parseXlsxOffMainThread(tinyWorkbook());
    expect(result.headers).toContain('name');
    expect(result.rows).toHaveLength(1);
    expect(StubWorker.instances).toHaveLength(0);
  });

  it('still cancels an in-flight parse as an abort, and stops the worker', async () => {
    StubWorker.behaviour = 'result';
    const controller = new AbortController();
    const pending = parseXlsxOffMainThread(tinyWorkbook(), undefined, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(StubWorker.instances[0]?.terminated).toBe(true);
  });
});
