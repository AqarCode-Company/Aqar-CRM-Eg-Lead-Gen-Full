import { describe, expect, it } from 'vitest';
import { createAbortableRequestController, createRequestSequenceGuard } from './requestSequence';

describe('request sequence guard', () => {
  it('only accepts the newest request', () => {
    const guard = createRequestSequenceGuard();
    const first = guard.begin();
    const second = guard.begin();

    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(second)).toBe(true);
  });

  it('invalidates in-flight work when a screen is disposed', () => {
    const guard = createRequestSequenceGuard();
    const request = guard.begin();

    guard.invalidate();

    expect(guard.isCurrent(request)).toBe(false);
  });

  it('allows a new request after invalidation', () => {
    const guard = createRequestSequenceGuard();
    const oldRequest = guard.begin();
    guard.invalidate();
    const newRequest = guard.begin();

    expect(guard.isCurrent(oldRequest)).toBe(false);
    expect(guard.isCurrent(newRequest)).toBe(true);
  });
});

describe('abortable request controller', () => {
  it('aborts the previous transport when a newer request starts', () => {
    const controller = createAbortableRequestController();
    const first = controller.begin();
    const second = controller.begin();

    expect(first.aborted).toBe(true);
    expect(second.aborted).toBe(false);
  });

  it('aborts the active transport when a screen is disposed', () => {
    const controller = createAbortableRequestController();
    const signal = controller.begin();

    controller.abort();

    expect(signal.aborted).toBe(true);
  });

  it('creates a fresh signal after disposal', () => {
    const controller = createAbortableRequestController();
    const previous = controller.begin();
    controller.abort();
    const next = controller.begin();

    expect(previous.aborted).toBe(true);
    expect(next.aborted).toBe(false);
  });
});
