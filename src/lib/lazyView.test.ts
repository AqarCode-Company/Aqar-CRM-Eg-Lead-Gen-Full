import { describe, expect, it } from 'vitest';
import { isChunkLoadError } from './lazyView';

/**
 * The failure a deploy causes, and only that one. Treating every error as a stale chunk would reload
 * a tab in a loop on a real bug; treating none of them as one leaves him on an English error screen.
 */
describe('isChunkLoadError', () => {
  it('recognises the messages browsers use when a hashed asset is gone', () => {
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module: https://x/assets/SocialView-Cdk_VZSR.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk 42 failed.'))).toBe(true);
    expect(isChunkLoadError({ name: 'ChunkLoadError', message: 'nope' })).toBe(true);
  });

  it('leaves a real application error alone', () => {
    expect(isChunkLoadError(new Error('Cannot read properties of null (reading id)'))).toBe(false);
    expect(isChunkLoadError(new Error('Firestore permission denied'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});
