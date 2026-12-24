import { describe, expect, it } from 'vitest';
import { captureRestoreTarget } from './focusRestore';

/**
 * Which element a dialog hands focus back to.
 *
 * The trap can mount more than once per open session, so the rule is about the second capture: a
 * capture that lands inside the panel must not replace the opener already recorded, or the restore
 * targets a field that unmounts with the dialog and focus falls to the body.
 */

describe('captureRestoreTarget', () => {
  it('records the opener when focus is outside the panel', () => {
    expect(captureRestoreTarget(null, 'opener', false)).toBe('opener');
  });

  it('keeps the recorded opener when the new capture is inside the panel', () => {
    expect(captureRestoreTarget('opener', 'field-inside', true)).toBe('opener');
  });

  it('keeps what it has when nothing is focused', () => {
    expect(captureRestoreTarget('opener', null, false)).toBe('opener');
    expect(captureRestoreTarget(null, null, true)).toBeNull();
  });

  it('does not invent an opener it never saw', () => {
    // A panel that mounts with focus already inside it has no opener to remember.
    expect(captureRestoreTarget(null, 'field-inside', true)).toBeNull();
  });
});
