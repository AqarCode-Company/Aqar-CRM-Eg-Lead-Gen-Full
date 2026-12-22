import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCsvOffMainThread } from './csvParse';

/**
 * A worker that is created and then fails is an error, not a reason to quietly parse on the main
 * thread. The old code caught the rejection and retried on the main thread, so the caller was
 * handed rows and never learned the worker had died - and the parse landed on the UI thread at
 * exactly the moment the worker was in trouble.
 *
 * These tests stand a stub `Worker` in for the real one, because the test environment has none.
 * The first two fail against the old fallback behaviour: they resolve with rows instead of
 * rejecting.
 */
type Listener = ((event: never) => void) | null;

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
        this.onmessage?.({ data: { type: 'error', error: 'Papa could not parse this sheet' } } as MessageEvent);
        return;
      }
      this.onmessage?.({
        data: { type: 'result', result: { fields: ['a'], rows: [{ a: '1' }] } },
      } as MessageEvent);
    });
  }

  terminate() {
    this.terminated = true;
  }

  addEventListener() {}
  removeEventListener() {}
}

const options = { header: true as const, skipEmptyLines: true as const };
const csv = 'name,city\nAcme,Cairo\nBeta,Giza\n';

describe('csv parsing when a worker fails', () => {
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
    await expect(parseCsvOffMainThread(csv, options)).rejects.toThrow('worker blew up mid-parse');
    expect(StubWorker.instances).toHaveLength(1);
    expect(StubWorker.instances[0]?.terminated).toBe(true);
  });

  it('rejects with the message a worker posts as an error instead of re-parsing on the main thread', async () => {
    StubWorker.behaviour = 'error-message';
    await expect(parseCsvOffMainThread(csv, options)).rejects.toThrow('Papa could not parse this sheet');
  });

  it('still parses on the main thread when no worker can be created at all', async () => {
    StubWorker.failOnConstruct = true;
    const result = await parseCsvOffMainThread(csv, options);
    expect(result.fields).toEqual(['name', 'city']);
    expect(result.rows).toHaveLength(2);
    expect(StubWorker.instances).toHaveLength(0);
  });

  it('still cancels an in-flight parse as an abort, and stops the worker', async () => {
    StubWorker.behaviour = 'result';
    const controller = new AbortController();
    const pending = parseCsvOffMainThread(csv, options, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(StubWorker.instances).toHaveLength(1);
    expect(StubWorker.instances[0]?.terminated).toBe(true);
  });
});
