import { describe, expect, it } from 'vitest';
import { captureRestoreTarget } from './focusRestore';

describe('captureRestoreTarget', () => {
  it('records an element focused outside the panel', () => {
    expect(captureRestoreTarget(null, 'trigger', false)).toBe('trigger');
  });

  it('keeps the opener when the trap re-mounts with focus already inside the dialog', () => {
    expect(captureRestoreTarget('trigger', 'dialog-field', true)).toBe('trigger');
  });

  it('keeps the opener when nothing is focused', () => {
    expect(captureRestoreTarget('trigger', null, false)).toBe('trigger');
  });

  it('starts recording when there was no earlier opener', () => {
    expect(captureRestoreTarget(null, null, true)).toBeNull();
  });
});
