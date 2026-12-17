import { describe, expect, it } from 'vitest';
import { createRequestSequenceGuard } from './requestSequence';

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
